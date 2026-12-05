import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { academicOptions, mappingKey, unique } from "@/lib/options";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role) return NextResponse.json({ error: "This account already has a portal role. Please sign in instead." }, { status: 403 });

    const body = await req.json();
    const role = String(body.role || "");
    const name = String(body.name || "").trim();
    const email = String(decoded.email || "").trim().toLowerCase();
    const allowedRoles = ["hod", "faculty_coordinator", "principal", "other"];
    if (!allowedRoles.includes(role)) return NextResponse.json({ error: "Select a valid registration role." }, { status: 400 });
    if (!name || !email) return NextResponse.json({ error: "Name and verified account email are required." }, { status: 400 });

    const profile: Record<string, any> = { uid: decoded.uid, role, name, email, createdAt: new Date().toISOString() };
    const mappings: any[] = [];

    if (role === "principal") {
      const college = String(body.college || "").trim();
      if (!college || !unique(academicOptions.map(o => o.college)).includes(college)) {
        return NextResponse.json({ error: "Select a valid college from the approved list." }, { status: 400 });
      }
      profile.college = college;
    } else if (role === "hod" || role === "faculty_coordinator") {
      const college = String(body.college || "").trim();
      const course = String(body.course || "").trim();
      if (!college || !course) return NextResponse.json({ error: "Select college and course." }, { status: 400 });
      const base = academicOptions.filter(o => o.college === college && o.course === course);
      if (!base.length) return NextResponse.json({ error: "Selected college/course combination is not available." }, { status: 400 });
      profile.college = college;
      profile.course = course;

      if (role === "hod") {
        const availableBranches = unique(base.map(o => o.branch));
        const selectedBranch = String(body.branch || (availableBranches.length === 1 ? availableBranches[0] : "")).trim();
        if (availableBranches.length && !availableBranches.includes(selectedBranch)) return NextResponse.json({ error: "Select a valid branch." }, { status: 400 });
        const branch = selectedBranch || "General";
        const rows = base.filter(o => o.branch === branch);
        if (!rows.length) return NextResponse.json({ error: "No academic mapping found for this branch." }, { status: 400 });
        mappings.push(...rows);
        profile.branch = branch;
      } else {
        const assignments = Array.isArray(body.assignments) ? body.assignments : [];
        if (!assignments.length) return NextResponse.json({ error: "Add at least one coordinator assignment." }, { status: 400 });
        const storedAssignments: any[] = [];
        for (const a of assignments) {
          const selectedBranch = String(a.branch || "").trim();
          const year = String(a.year || "").trim();
          const semester = String(a.semester || "").trim();
          if (!year) return NextResponse.json({ error: "Select year for every assignment." }, { status: 400 });
          const candidates = base.filter(o => (!selectedBranch || o.branch === selectedBranch) && o.year === year && (!semester || o.semester === semester));
          if (!candidates.length) return NextResponse.json({ error: "One selected academic combination is not available." }, { status: 400 });
          const availableSections = unique(candidates.map(o => o.section));
          const chosen = Array.isArray(a.sections) ? a.sections.map((x: any) => String(x)) : [];
          if (availableSections.length) {
            if (!chosen.length || chosen.some((s: string) => !availableSections.includes(s))) return NextResponse.json({ error: "Select valid section(s) for every assignment." }, { status: 400 });
            for (const section of chosen) {
              const match = candidates.find(o => o.section === section);
              if (match) mappings.push(match);
            }
          } else mappings.push(...candidates);
          storedAssignments.push({ branch: selectedBranch || candidates[0].branch, year, semester, sections: chosen });
        }
        profile.assignments = storedAssignments;
      }
    }

    const mappingKeys = [...new Set(mappings.map(mappingKey))];
    profile.mappingKeys = mappingKeys;
    const user = await adminAuth().getUser(decoded.uid);
    await adminAuth().setCustomUserClaims(decoded.uid, {
      ...(user.customClaims || {}),
      role,
      mappingKeys: Object.fromEntries(mappingKeys.map(key => [key, true])),
    });
    await adminDb().ref(`users/${decoded.uid}`).set(profile);
    return NextResponse.json({ ok: true, role, redirect: role === "principal" ? "/principal" : role === "faculty_coordinator" ? "/faculty-coordinator" : role === "other" ? "/other" : "/hod" });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Registration failed." }, { status: 400 });
  }
}
