import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { buildReportStudentDirectory } from "@/lib/report-students";

export const runtime = "nodejs";

function norm(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

export async function GET(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "principal") {
      return NextResponse.json({ error: "Principal access required." }, { status: 403 });
    }

    const db = adminDb();
    const [profileSnap, reportsSnap, directorySnap, usersSnap] = await Promise.all([
      db.ref(`users/${decoded.uid}`).get(),
      db.ref("reports").get(),
      db.ref("uniqueStudentDirectory").get(),
      db.ref("users").get(),
    ]);

    if (!profileSnap.exists()) {
      return NextResponse.json({ error: "Principal profile not found." }, { status: 404 });
    }

    const profile = profileSnap.val() || {};
    const college = norm(profile.college);
    if (!college) {
      return NextResponse.json({ error: "Principal college is not configured." }, { status: 403 });
    }

    const students = buildReportStudentDirectory(
      reportsSnap.val() || {},
      directorySnap.val() || {}
    ).filter((student) => norm(student.college) === college);

    const staff = Object.values(usersSnap.val() || {}).filter((u: any) =>
      norm(u?.college) === college &&
      ["hod", "faculty_coordinator", "other", "principal"].includes(u?.role)
    );

    return NextResponse.json({ profile, students, staff, count: students.length });
  } catch (error: any) {
    console.error("Principal dashboard data error:", error);
    return NextResponse.json({ error: error?.message || "Unable to load Principal data." }, { status: 400 });
  }
}
