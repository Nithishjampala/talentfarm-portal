import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { mappingKey } from "@/lib/options";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const h = req.headers.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";

    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const decoded = await adminAuth().verifyIdToken(token);

    if (decoded.role !== "admin") {
      return NextResponse.json(
        { error: "Admin access required" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rows = body.students;

    if (!Array.isArray(rows) || !rows.length) {
      return NextResponse.json(
        { error: "No student rows received." },
        { status: 400 }
      );
    }

    if (rows.length > 4000) {
      return NextResponse.json(
        { error: "Maximum 4,000 rows per upload." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    const timestamp = new Date().toISOString();

    for (const s of rows) {
      const recordId = String(s.recordId || "").trim();

      if (!recordId) {
        throw new Error("Each row needs a recordId.");
      }

      for (const field of ["rollNo", "name", "college", "course", "year"]) {
        if (!String(s[field] ?? "").trim()) {
          const label: Record<string, string> = {
            rollNo: "Roll No.", name: "Student", college: "College",
            course: "Course", year: "Year"
          };
          throw new Error(`Student row is missing ${label[field] || field}.`);
        }
      }

      const key = mappingKey(s);

      updates[`students/${key}/${recordId}`] = {
        ...s,

        recordId,
        branch: String(s.branch || "General").trim(),

        // Student details
        rollNo: String(s.rollNo || "").trim(),
        name: String(s.name || "").trim(),
        email: String(s.email || "").trim(),
        studentId: String(s.studentId || "").trim(),

        // Attendance details
        totalSessions: s.totalSessions ?? "",
        sessionsAttended: s.sessionsAttended ?? "",
        attendancePercentage: s.attendancePercentage ?? "",
        sessionTopic: s.sessionTopic ?? "",
        sessionType: s.sessionType ?? "",

        // Project details
        cohort: s.cohort ?? "",
        psId: s.psId ?? "",
        psName: s.psName ?? "",
        team: s.team ?? "",
        projectStatus: s.projectStatus ?? "",
        enrollmentDate: s.enrollmentDate ?? "",

        // Feedback details
        feedback: s.feedback ?? "",
        feedbackRating: s.feedbackRating ?? "",
        feedbackSubmittedDate: s.feedbackSubmittedDate ?? "",

        updatedAt: timestamp,
      };
    }

    await adminDb().ref().update(updates);

    return NextResponse.json({
      ok: true,
      count: rows.length,
      message: "Master data imported successfully.",
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || "Import failed" },
      { status: 400 }
    );
  }
}