
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { Buffer } from "buffer";

export const runtime = "nodejs";

const ROOT = "uniqueStudentDirectory";

type StudentRecord = {
  key: string;
  name: string;
  email: string;
  rollNo: string;
  college: string;
  course: string;
  branch: string;
  year: string;
  semester: string;
  section: string;
  reports: string[];
};

const STUDENT_FIELDS = [
  "name",
  "email",
  "rollNo",
  "college",
  "course",
  "branch",
  "year",
  "semester",
  "section",
] as const;

type StudentField = (typeof STUDENT_FIELDS)[number];

function keyFor(identity: string) {
  return Buffer.from(identity.trim().toLowerCase(), "utf8").toString("base64url");
}

async function verify(req: NextRequest, write = false) {
  const header = req.headers.get("authorization") || "";

  if (!header.startsWith("Bearer ")) {
    throw new Error("Unauthorized");
  }

  const decoded = await adminAuth().verifyIdToken(header.slice(7).trim());
  const role = String(decoded.role || "");

  if (
    ![
      "admin",
      "management",
      "principal",
      "hod",
      "faculty_coordinator",
    ].includes(role)
  ) {
    throw new Error("Access denied");
  }

  if (write && role !== "admin") {
    throw new Error("Admin access required");
  }

  return decoded;
}

function identity(student: Partial<StudentRecord>) {
  const email = String(student.email || "").trim().toLowerCase();
  const roll = String(student.rollNo || "").trim().toLowerCase();

  if (!email && !roll) {
    throw new Error("Email or Roll No. is required.");
  }

  return email || `roll:${roll}`;
}

function clean(input: any): Omit<StudentRecord, "key" | "reports"> {
  const result: Record<StudentField, string> = {
    name: String(input?.name ?? "").trim(),
    email: String(input?.email ?? "").trim(),
    rollNo: String(input?.rollNo ?? "").trim(),
    college: String(input?.college ?? "").trim(),
    course: String(input?.course ?? "").trim(),
    branch: String(input?.branch ?? "").trim(),
    year: String(input?.year ?? "").trim(),
    semester: String(input?.semester ?? "").trim(),
    section: String(input?.section ?? "").trim(),
  };

  if (!result.name || !result.college) {
    throw new Error("Name and College are required.");
  }

  identity(result);

  return result;
}

function normalize(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function field(row: Record<string, any>, aliases: string[]) {
  const wanted = aliases.map((x) =>
    x.toLowerCase().replace(/[^a-z0-9]/g, "")
  );

  const found = Object.keys(row).find((key) =>
    wanted.includes(key.toLowerCase().replace(/[^a-z0-9]/g, ""))
  );

  return found ? String(row[found] ?? "").trim() : "";
}

function reportStudent(
  row: Record<string, any>,
  report: string
): Omit<StudentRecord, "key"> {
  return {
    name: field(row, ["Student", "Participant", "Name"]),
    email: field(row, ["Email", "Learner Email"]),
    rollNo: field(row, ["Roll No.", "Roll No", "Roll Number"]),
    college: field(row, ["College", "College Name"]),
    course: field(row, ["Course"]),
    branch: field(row, ["Branch"]),
    year: field(row, ["Year"]),
    semester: field(row, ["Semester"]),
    section: field(row, ["Section"]),
    reports: [report],
  };
}

function matchesAssignment(student: StudentRecord, assignment: any) {
  const coreMatches = ["branch", "year", "semester"].every((key) => {
    const expected = normalize(assignment?.[key]);

    return !expected || normalize(student[key as "branch" | "year" | "semester"]) === expected;
  });

  if (!coreMatches) {
    return false;
  }

  // Faculty Coordinator assignments can contain multiple sections.
  const selectedSections = Array.isArray(assignment?.sections)
    ? assignment.sections
        .map((section: unknown) => normalize(section))
        .filter(Boolean)
    : assignment?.section
      ? [normalize(assignment.section)]
      : [];

  return (
    !selectedSections.length ||
    selectedSections.includes(normalize(student.section))
  );
}

export async function GET(req: NextRequest) {
  try {
    const decoded = await verify(req, false);
    const db = adminDb();

    const [reportsSnap, directorySnap, profileSnap] = await Promise.all([
      db.ref("reports").get(),
      db.ref(ROOT).get(),
      db.ref(`users/${decoded.uid}`).get(),
    ]);

    const role = String(decoded.role || "");
    const profile = profileSnap.val() || {};
    const reportsTree = reportsSnap.val() || {};

    // Store each unique student using email first, then Roll No.
    const merged = new Map<string, StudentRecord>();

    const reportLabels: Record<string, string> = {
      attendance: "Attendance",
      quiz: "Quiz Details",
      problem_submissions: "Problem Statement Submissions",
      live_feedback: "Live Session Feedback",
    };

    for (const [reportType, records] of Object.entries(reportsTree) as [
      string,
      any,
    ][]) {
      const label = reportLabels[reportType];

      if (!label || !records || typeof records !== "object") {
        continue;
      }

      for (const [, raw] of Object.entries(records) as [string, any][]) {
        if (!raw || typeof raw !== "object") {
          continue;
        }

        const row = reportStudent(raw, label);
        const email = normalize(row.email);
        const roll = normalize(row.rollNo);

        const studentIdentity =
          email || (roll ? `roll:${roll}` : "");

        if (!studentIdentity) {
          continue;
        }

        const existing: StudentRecord = merged.get(studentIdentity) || {
          key: studentIdentity,
          name: "",
          email: "",
          rollNo: "",
          college: "",
          course: "",
          branch: "",
          year: "",
          semester: "",
          section: "",
          reports: [],
        };

        // Fill missing student details from other uploaded reports.
        for (const key of STUDENT_FIELDS) {
          existing[key] ||= row[key];
        }

        if (!existing.reports.includes(label)) {
          existing.reports.push(label);
        }

        merged.set(studentIdentity, existing);
      }
    }

    // Apply manually added or updated student records.
    const directory = directorySnap.val() || {};
    const overrides = directory.overrides || {};

    for (const value of Object.values(overrides) as any[]) {
      if (!value) {
        continue;
      }

      const email = normalize(value.email);
      const roll = normalize(value.rollNo);
      const studentIdentity = email || (roll ? `roll:${roll}` : "");

      if (!studentIdentity) {
        continue;
      }

      const existing = merged.get(studentIdentity);

      const updatedStudent: StudentRecord = {
        key: studentIdentity,
        name: String(value.name || existing?.name || ""),
        email: String(value.email || existing?.email || ""),
        rollNo: String(value.rollNo || existing?.rollNo || ""),
        college: String(value.college || existing?.college || ""),
        course: String(value.course || existing?.course || ""),
        branch: String(value.branch || existing?.branch || ""),
        year: String(value.year || existing?.year || ""),
        semester: String(value.semester || existing?.semester || ""),
        section: String(value.section || existing?.section || ""),
        reports:
          existing?.reports?.length
            ? existing.reports
            : ["Manually Added"],
      };

      merged.set(studentIdentity, updatedStudent);
    }

    // Exclude records hidden by Admin.
    const hidden = new Set(
      Object.values(directory.hidden || {})
        .filter((value): value is string => typeof value === "string")
        .map(normalize)
    );

    let students: StudentRecord[] = [...merged.values()].filter(
      (student) => !hidden.has(normalize(student.key))
    );

    // Principal, HOD and Faculty Coordinator college restrictions.
    if (
      role === "principal" ||
      role === "hod" ||
      role === "faculty_coordinator"
    ) {
      const college = normalize(profile.college);

      students = students.filter(
        (student) =>
          college && normalize(student.college) === college
      );
    }

    // HOD can view only their assigned branch.
    if (role === "hod") {
      const branch = normalize(profile.branch);

      students = students.filter(
        (student) =>
          branch && normalize(student.branch) === branch
      );
    }

    // Faculty Coordinator can view only assigned combinations.
    if (role === "faculty_coordinator") {
      const assignments = Array.isArray(profile.assignments)
        ? profile.assignments
        : [];

      students = students.filter((student) =>
        assignments.some((assignment: any) =>
          matchesAssignment(student, assignment)
        )
      );
    }

    students.sort((a, b) =>
      String(a.name).localeCompare(String(b.name))
    );

    return NextResponse.json({
      students,
      count: students.length,
      profile: {
        name: String(profile.name || ""),
        email: String(profile.email || ""),
        college: String(profile.college || ""),
        course: String(profile.course || ""),
        branch: String(profile.branch || ""),
        role,
        assignments: Array.isArray(profile.assignments)
          ? profile.assignments
          : [],
      },
    });
  } catch (e: any) {
    const message =
      e?.message || "Unable to load student information.";

    const status =
      message === "Unauthorized"
        ? 401
        : message === "Access denied"
          ? 403
          : 500;

    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    await verify(req, true);

    const body = await req.json();
    const db = adminDb().ref(ROOT);

    if (body.action === "create" || body.action === "update") {
      const student = clean(body.student);
      const newIdentity = identity(student);
      const newKey = keyFor(newIdentity);

      const oldIdentity = String(body.oldKey || "");
      const oldEncoded = oldIdentity ? keyFor(oldIdentity) : "";

      const updates: Record<string, any> = {};

      if (
        body.action === "update" &&
        oldEncoded &&
        oldEncoded !== newKey
      ) {
        updates[`overrides/${oldEncoded}`] = null;
        updates[`hidden/${oldEncoded}`] = oldIdentity;
      }

      updates[`overrides/${newKey}`] = {
        ...student,
        updatedAt: new Date().toISOString(),
      };

      updates[`hidden/${newKey}`] = null;

      await db.update(updates);

      return NextResponse.json({
        ok: true,
        key: newKey,
      });
    }

    if (body.action === "delete") {
      const rawIdentity = String(body.key || "");

      if (!rawIdentity || rawIdentity.length > 512) {
        throw new Error("Invalid student identity.");
      }

      const key = keyFor(rawIdentity);

      await db.child(`hidden/${key}`).set(rawIdentity);
      await db.child(`overrides/${key}`).remove();

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json(
      { error: "Unknown action." },
      { status: 400 }
    );
  } catch (e: any) {
    const message = e?.message || "Student operation failed.";

    const status =
      message === "Unauthorized"
        ? 401
        : message === "Admin access required"
          ? 403
          : 400;

    return NextResponse.json({ error: message }, { status });
  }
}
