import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
const cleanKey = (v: string) => v.replace(/[\uFF0E\uFF03\uFF04\uFF0F\uFF3B\uFF3D]/g, c => ({ "\uFF0E":".","\uFF03":"#","\uFF04":"$","\uFF0F":"/","\uFF3B":"[","\uFF3D":"]" }[c] || c));
function field(row: any, aliases: string[]) {
  const wanted = aliases.map(x => x.toLowerCase().replace(/[^a-z0-9]/g,""));
  const k = Object.keys(row || {}).find(x => wanted.includes(cleanKey(x).toLowerCase().replace(/[^a-z0-9]/g,"")));
  return k ? String(row[k] ?? "").trim() : "";
}
function belongs(row: any, profile: any, role: string) {
  if (role === "admin" || role === "management") return true;
  if (norm(field(row,["College","College Name"])) !== norm(profile.college)) return false;
  if (role === "principal") return true;
  if (role === "hod") return norm(field(row,["Branch"])) === norm(profile.branch);
  if (role === "faculty_coordinator") {
    const assignments = Array.isArray(profile.assignments) ? profile.assignments : [];
    return assignments.some((a:any) => {
      const checks = ["branch","year","semester"].every(k => !norm(a[k]) || norm(field(row,[k])) === norm(a[k]));
      const sections = Array.isArray(a.sections) ? a.sections.map(norm) : (a.section ? [norm(a.section)] : []);
      return checks && (!sections.length || sections.includes(norm(field(row,["Section"]))));
    });
  }
  return false;
}
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return NextResponse.json({error:"Unauthorized"},{status:401});
    const decoded = await adminAuth().verifyIdToken(authHeader.slice(7).trim());
    const role = String(decoded.role || "");
    if (!["admin","management","principal","hod","faculty_coordinator"].includes(role))
      return NextResponse.json({error:"Access denied"},{status:403});
    const key = req.nextUrl.searchParams.get("key") || "";
    if (!key) return NextResponse.json({error:"Student key is required."},{status:400});
    const db = adminDb();
    const [reportsSnap, profileSnap] = await Promise.all([
      db.ref("reports").get(), db.ref(`users/${decoded.uid}`).get()
    ]);
    const profile = profileSnap.val() || {};
    const [email, roll] = key.startsWith("roll:") ? ["",key.slice(5)] : [key,""];
    const reports = reportsSnap.val() || {};
    const result: Record<string, any[]> = {};
    const labels: Record<string,string> = {
      attendance:"Attendance by Session", quiz:"Quiz Details",
      live_feedback:"Session Feedback", problem_submissions:"Problem Statements"
    };
    let student: any = null;
    for (const type of Object.keys(labels)) {
      const rows = Object.entries(reports[type] || {}).map(([id, raw]:[string,any]) => ({
        id, ...Object.fromEntries(Object.entries(raw || {}).map(([k,v]) => [cleanKey(k),v]))
      })).filter(row => {
        const matches = email ? norm(field(row,["Email","Learner Email"])) === norm(email)
          : norm(field(row,["Roll No.","Roll No","Roll Number"])) === norm(roll);
        return matches && belongs(row,profile,role);
      });
      result[type] = rows;
      if (!student) {
        const first = rows[0];
        if (first) student = {
          name:field(first,["Student","Participant","Name"]), email:field(first,["Email","Learner Email"]),
          rollNo:field(first,["Roll No.","Roll No","Roll Number"]), college:field(first,["College","College Name"]),
          course:field(first,["Course"]), branch:field(first,["Branch"]), year:field(first,["Year"]),
          semester:field(first,["Semester"]), section:field(first,["Section"]), mobile:field(first,["Mobile"])
        };
      }
    }
    const directorySnap = await db.ref("uniqueStudentDirectory").get();
    const overrides = Object.values(directorySnap.val()?.overrides || {}) as any[];
    const override = overrides.find(v => email ? norm(v.email) === norm(email) : norm(v.rollNo) === norm(roll));
    if (override) student = { ...(student || {}), ...override };
    if (!student) return NextResponse.json({error:"No student report data found or you do not have access."},{status:404});
    const quizzes = result.quiz;
    const completed = quizzes.filter(r => /attend|complete|submitted|pass/i.test(field(r,["Status"]))).length;
    const problems = result.problem_submissions;
    const enrolled = new Set(problems.map(r => field(r,["PS ID","PS Name"]).trim()).filter(Boolean));
    const problemCompleted = problems.filter(r => /complete|submitted|approved/i.test(field(r,["Submission Status","Assignment Status","Status"]))).length;
    return NextResponse.json({
      student, reports:result,
      summary:{quizTotal:quizzes.length,quizAttended:completed,quizNotAttended:Math.max(0,quizzes.length-completed),
        sessionsTotal:result.attendance.reduce((n,r)=>n+(Number(field(r,["Total Sessions"]))||0),0),
        sessionsAttended:result.attendance.reduce((n,r)=>n+(Number(field(r,["Sessions Attended"]))||0),0),
        feedbackCount:result.live_feedback.length,problemEnrolled:enrolled.size,problemCompleted}
    });
  } catch(e:any) {
    const message=e?.message || "Unable to load student details.";
    return NextResponse.json({error:message},{status:message==="Unauthorized"?401:403});
  }
}
