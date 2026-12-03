import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "management") return NextResponse.json({ error: "Management access required." }, { status: 403 });
    const [studentsSnap, usersSnap] = await Promise.all([adminDb().ref("students").get(), adminDb().ref("users").get()]);
    const studentsTree = studentsSnap.val() || {};
    const students = Object.values(studentsTree).flatMap((group: any) => Object.values(group || {}));
    const users = Object.values(usersSnap.val() || {}).filter((u: any) => ["hod", "faculty_coordinator", "principal", "other", "management"].includes(u.role));
    const colleges = [...new Set(students.map((s: any) => String(s.college || "").trim()).filter(Boolean).concat(users.map((u: any) => String(u.college || "").trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
    return NextResponse.json({ students, users, colleges });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Unable to load Management data." }, { status: 400 });
  }
}
