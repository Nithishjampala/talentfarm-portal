
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { REPORT_CONFIG, type ReportType } from "@/lib/report-config";

export const runtime = "nodejs";

function isValidReportType(value: string): value is ReportType {
  return Object.prototype.hasOwnProperty.call(REPORT_CONFIG, value);
}

function normalize(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

// Decode Firebase-safe header characters back to original Excel headers.
function decodeFirebaseKeys(row: Record<string, any>) {
  const replacements: Record<string, string> = {
    "\uFF0E": ".",
    "\uFF03": "#",
    "\uFF04": "$",
    "\uFF0F": "/",
    "\uFF3B": "[",
    "\uFF3D": "]"
  };

  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(
        /[\uFF0E\uFF03\uFF04\uFF0F\uFF3B\uFF3D]/g,
        (char) => replacements[char]
      ),
      value
    ])
  );
}

function getField(row: Record<string, any>, names: string[]): string {
  const wanted = names.map((name) =>
    name.toLowerCase().replace(/[^a-z0-9]/g, "")
  );

  const key = Object.keys(row).find((item) =>
    wanted.includes(item.toLowerCase().replace(/[^a-z0-9]/g, ""))
  );

  return key ? String(row[key] ?? "").trim() : "";
}

function assignmentMatches(
  row: Record<string, any>,
  assignment: any
): boolean {
  const checks: Array<[string[], unknown]> = [
    [["Branch"], assignment.branch],
    [["Year"], assignment.year],
    [["Semester"], assignment.semester]
  ];

  const matchesCore = checks.every(([fields, expected]) => {
    if (
      expected === undefined ||
      expected === null ||
      String(expected).trim() === ""
    ) {
      return true;
    }

    const actual = getField(row, fields);
    return !!actual && normalize(actual) === normalize(expected);
  });

  if (!matchesCore) return false;

  // Registration stores selected sections as an array, not `section`.
  const selectedSections = Array.isArray(assignment.sections)
    ? assignment.sections.map((section: unknown) => normalize(section)).filter(Boolean)
    : assignment.section
      ? [normalize(assignment.section)]
      : [];

  if (!selectedSections.length) return true;
  const actualSection = normalize(getField(row, ["Section"]));
  return !!actualSection && selectedSections.includes(actualSection);
}

export async function GET(request: NextRequest) {
  try {
    // 1. Verify Firebase ID token
    const authorization = request.headers.get("authorization") || "";

    if (!authorization.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized. Please login again." },
        { status: 401 }
      );
    }

    let decoded;

    try {
      decoded = await adminAuth().verifyIdToken(
        authorization.slice(7).trim()
      );
    } catch {
      return NextResponse.json(
        { error: "Invalid or expired login session." },
        { status: 401 }
      );
    }

    // 2. Validate role
    const role = String(decoded.role ?? "");

    const allowedRoles = [
      "admin",
      "management",
      "principal",
      "hod",
      "faculty_coordinator"
    ];

    if (!allowedRoles.includes(role)) {
      return NextResponse.json(
        { error: "Access denied." },
        { status: 403 }
      );
    }

    // 3. Validate report type
    const reportType =
      request.nextUrl.searchParams.get("type") || "";

    if (!isValidReportType(reportType)) {
      return NextResponse.json(
        { error: "Invalid report type." },
        { status: 400 }
      );
    }

    // 4. Read Firebase report data
    const database = adminDb();

    const reportSnapshot = await database
      .ref(`reports/${reportType}`)
      .get();

    const reportData = reportSnapshot.val() || {};

    // Decode stored keys before displaying or filtering.
    const allRows = Object.entries(reportData).map(
      ([id, value]: [string, any]) => ({
        id,
        ...decodeFirebaseKeys(value || {})
      })
    );

    // 5. Admin and Management can view all reports.
    if (role === "admin" || role === "management") {
      return NextResponse.json({
        success: true,
        reportType,
        count: allRows.length,
        rows: allRows
      });
    }

    // 6. Get user profile for other roles.
    const profileSnapshot = await database
      .ref(`users/${decoded.uid}`)
      .get();

    if (!profileSnapshot.exists()) {
      return NextResponse.json(
        { error: "User profile not found." },
        { status: 404 }
      );
    }

    const profile = profileSnapshot.val() || {};

    const college = normalize(profile.college);

    if (!college) {
      return NextResponse.json(
        { error: "College is not assigned to your account." },
        { status: 403 }
      );
    }

    // 7. Restrict records to the user's college.
    let scopedRows = allRows.filter(
      (row) =>
        normalize(getField(row, ["College", "College Name"])) === college
    );

    // 8. Principal can view all reports within their college.
    if (role === "principal") {
      return NextResponse.json({
        success: true,
        reportType,
        count: scopedRows.length,
        rows: scopedRows
      });
    }

    // 9. HOD and Faculty Coordinator need Branch-level filtering.
    const hasBranchColumn = REPORT_CONFIG[reportType].headers.some(
      (header) => normalize(header) === "branch"
    );

    if (!hasBranchColumn) {
      return NextResponse.json(
        {
          error:
            `The ${REPORT_CONFIG[reportType].label} format does not contain a Branch column. ` +
            "Branch-level access cannot be verified, so this report is not available for your role."
        },
        { status: 403 }
      );
    }

    // 10. HOD access
    if (role === "hod") {
      const branch = normalize(profile.branch);

      if (!branch) {
        return NextResponse.json(
          { error: "Branch is not assigned to your HOD account." },
          { status: 403 }
        );
      }

      scopedRows = scopedRows.filter(
        (row) => normalize(getField(row, ["Branch"])) === branch
      );
    }

    // 11. Faculty Coordinator access
    if (role === "faculty_coordinator") {
      const assignments = Array.isArray(profile.assignments)
        ? profile.assignments
        : [];

      if (!assignments.length) {
        return NextResponse.json(
          {
            error:
              "No academic assignments are configured for your account."
          },
          { status: 403 }
        );
      }

      scopedRows = scopedRows.filter((row) =>
        assignments.some((assignment: any) =>
          assignmentMatches(row, assignment)
        )
      );
    }

    // 12. Return authorized records
    return NextResponse.json({
      success: true,
      reportType,
      count: scopedRows.length,
      rows: scopedRows
    });

  } catch (error) {
    console.error("Report fetch error:", error);

    return NextResponse.json(
      { error: "Unable to fetch reports." },
      { status: 500 }
    );
  }
}
