
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { REPORT_CONFIG, type ReportType } from "@/lib/report-config";

export const runtime = "nodejs";

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function isValidReportType(value: unknown): value is ReportType {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(REPORT_CONFIG, value)
  );
}

// Firebase does not allow these characters in object keys.
// Use reversible Unicode replacements to preserve original Excel headers.
function encodeFirebaseKey(key: string): string {
  const replacements: Record<string, string> = {
    ".": "\uFF0E",
    "#": "\uFF03",
    "$": "\uFF04",
    "/": "\uFF0F",
    "[": "\uFF3B",
    "]": "\uFF3D"
  };

  return key.replace(/[.#$/\[\]]/g, (char) => replacements[char]);
}

export async function POST(request: NextRequest) {
  try {
    // 1. Verify Firebase ID token
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized. Please login again." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return NextResponse.json(
        { error: "Missing authentication token." },
        { status: 401 }
      );
    }

    let decodedToken;

    try {
      decodedToken = await adminAuth().verifyIdToken(token);
    } catch {
      return NextResponse.json(
        { error: "Invalid or expired login session." },
        { status: 401 }
      );
    }

    // 2. Only admin can upload reports
    if (decodedToken.role !== "admin") {
      return NextResponse.json(
        { error: "Access denied. Admin permission required." },
        { status: 403 }
      );
    }

    // 3. Read request body
    const body = await request.json();
    const { reportType, headers, rows } = body ?? {};

    if (!isValidReportType(reportType)) {
      return NextResponse.json(
        { error: "Invalid report type selected." },
        { status: 400 }
      );
    }

    if (!Array.isArray(headers) || !Array.isArray(rows)) {
      return NextResponse.json(
        { error: "Invalid upload data. Headers and rows are required." },
        { status: 400 }
      );
    }

    const config = REPORT_CONFIG[reportType];

    // 4. Validate exact Excel column format
    const expectedHeaders = config.headers.map(normalizeHeader);
    const uploadedHeaders = headers.map(normalizeHeader);

    if (uploadedHeaders.length !== expectedHeaders.length) {
      return NextResponse.json(
        {
          error:
            `Invalid ${config.label} Excel format. ` +
            `Expected exactly ${config.headers.length} columns.`
        },
        { status: 400 }
      );
    }

    const duplicateHeaders =
      new Set(uploadedHeaders).size !== uploadedHeaders.length;

    if (duplicateHeaders) {
      return NextResponse.json(
        { error: "Duplicate column names found in the Excel file." },
        { status: 400 }
      );
    }

    const headersMatch = expectedHeaders.every(
      (header, index) => header === uploadedHeaders[index]
    );

    if (!headersMatch) {
      return NextResponse.json(
        {
          error:
            `Incorrect column format for ${config.label}. ` +
            "Please download and use the correct template."
        },
        { status: 400 }
      );
    }

    // 5. Validate row count
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "Excel file contains no records." },
        { status: 400 }
      );
    }

    if (rows.length > 4000) {
      return NextResponse.json(
        { error: "Maximum 4,000 records are allowed per upload." },
        { status: 400 }
      );
    }

    // 6. Validate required fields and normalize row values
    const normalizedRows: Record<string, string>[] = [];

    for (let index = 0; index < rows.length; index++) {
      const originalRow = rows[index];

      if (
        !originalRow ||
        typeof originalRow !== "object" ||
        Array.isArray(originalRow)
      ) {
        return NextResponse.json(
          { error: `Invalid data in Excel row ${index + 2}.` },
          { status: 400 }
        );
      }

      const row: Record<string, string> = {};

      for (const header of config.headers) {
        const matchingKey = Object.keys(originalRow).find(
          (key) => normalizeHeader(key) === normalizeHeader(header)
        );

        row[header] = matchingKey
          ? cellText(originalRow[matchingKey])
          : "";
      }

      const missingFields = config.required.filter(
        (field) => !row[field]
      );

      if (missingFields.length > 0) {
        return NextResponse.json(
          {
            error:
              `Excel row ${index + 2} is missing required value(s): ` +
              `${missingFields.join(", ")}. No data was uploaded.`
          },
          { status: 400 }
        );
      }

      normalizedRows.push(row);
    }

    // 7. Prepare Firebase records
    // Keep reports separate from the students master database.
    const database = adminDb();
    const reportRef = database.ref(`reports/${reportType}`);
    const updates: Record<string, unknown> = {};
    const uploadedAt = new Date().toISOString();

    for (const row of normalizedRows) {
      const recordKey = reportRef.push().key;

      if (!recordKey) {
        throw new Error("Unable to generate Firebase record key.");
      }

      // Encode Excel headers only for Firebase storage.
      const firebaseSafeRow = Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          encodeFirebaseKey(key),
          value
        ])
      );

      updates[recordKey] = {
        ...firebaseSafeRow,
        reportType,
        uploadedAt,
        uploadedBy: decodedToken.uid
      };
    }

    // 8. Save all records together
    await reportRef.update(updates);

    return NextResponse.json({
      success: true,
      message: `${config.label} uploaded successfully.`,
      reportType,
      count: normalizedRows.length
    });

  } catch (error) {
    console.error("Report import error:", error);

    return NextResponse.json(
      { error: "Unable to import report. Please check the server logs." },
      { status: 500 }
    );
  }
}
