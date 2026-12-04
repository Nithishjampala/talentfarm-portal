import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { buildReportStudentDirectory } from "@/lib/report-students";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "management") {
      return NextResponse.json({ error: "Management access required." }, { status: 403 });
    }

    const db = adminDb();
    const [reportsSnap, directorySnap, usersSnap] = await Promise.all([
      db.ref("reports").get(),
      db.ref("uniqueStudentDirectory").get(),
      db.ref("users").get(),
    ]);

    const students = buildReportStudentDirectory(
      reportsSnap.val() || {},
      directorySnap.val() || {}
    );
    const users = Object.values(usersSnap.val() || {}).filter((u: any) =>
      ["hod", "faculty_coordinator", "principal", "other", "management"].includes(u?.role)
    );
    const colleges = [...new Set(
      students.map((s) => s.college).filter(Boolean)
        .concat(users.map((u: any) => String(u?.college || "").trim()).filter(Boolean))
    )].sort((a, b) => a.localeCompare(b));

    return NextResponse.json({ students, users, colleges, count: students.length });
  } catch (error: any) {
    console.error("Management dashboard data error:", error);
    return NextResponse.json({ error: error?.message || "Unable to load Management data." }, { status: 400 });
  }
}
