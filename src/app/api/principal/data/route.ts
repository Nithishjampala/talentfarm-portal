import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "principal") return NextResponse.json({ error: "Principal access required." }, { status: 403 });
    const profileSnap = await adminDb().ref(`users/${decoded.uid}`).get();
    if (!profileSnap.exists()) return NextResponse.json({ error: "Principal profile not found." }, { status: 404 });
    const profile = profileSnap.val();
    const [studentsSnap, usersSnap] = await Promise.all([adminDb().ref("students").get(), adminDb().ref("users").get()]);
    const studentsTree = studentsSnap.val() || {};
    const students = Object.values(studentsTree).flatMap((group: any) => Object.values(group || {})).filter((s: any) => String(s.college || "").trim() === String(profile.college || "").trim());
    const staff = Object.values(usersSnap.val() || {}).filter((u: any) => String(u.college || "").trim() === String(profile.college || "").trim() && ["hod", "faculty_coordinator", "other", "principal"].includes(u.role));
    return NextResponse.json({ profile, students, staff });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Unable to load Principal data." }, { status: 400 });
  }
}
