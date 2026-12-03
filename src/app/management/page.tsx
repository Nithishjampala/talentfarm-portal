"use client";
import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";

export default function ManagementDashboard() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [colleges, setColleges] = useState<string[]>([]);
  const [college, setCollege] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) { router.replace("/"); return; }
      try {
        const token = await user.getIdTokenResult(true);
        if (token.claims.role !== "management") { await signOut(auth); router.replace("/"); return; }
        const response = await fetch("/api/management/data", { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load Management data.");
        setStudents(data.students || []); setUsers(data.users || []); setColleges(data.colleges || []); setReady(true);
      } catch (e: any) { setError(e.message || "Unable to load dashboard."); }
    });
    return () => unsubscribe();
  }, [router]);
  const filteredStudents = useMemo(() => students.filter(s => (college === "all" || s.college === college) && (!query.trim() || [s.rollNo,s.name,s.email,s.college,s.course,s.branch].some(v => String(v||"").toLowerCase().includes(query.toLowerCase())))), [students,college,query]);
  const filteredUsers = users.filter(u => (college === "all" || u.college === college) && (!query.trim() || [u.name,u.email,u.college,u.role,u.course].some(v => String(v||"").toLowerCase().includes(query.toLowerCase()))));
  async function logout() { await signOut(auth); router.replace("/"); }
  const count = (role: string) => users.filter(u => u.role === role).length;
  return <main className="shell"><header className="top"><div><div className="brand">TalentFarm / Management</div><p className="muted">Institution-wide overview and records</p></div><button className="btn secondary" onClick={logout}>Logout</button></header>
    {ready ? <>
      <div className="grid"><div className="card"><div className="muted">Total students</div><div className="stat">{students.length}</div></div><div className="card"><div className="muted">Colleges</div><div className="stat">{colleges.length}</div></div><div className="card"><div className="muted">HODs</div><div className="stat">{count("hod")}</div></div><div className="card"><div className="muted">Principals</div><div className="stat">{count("principal")}</div></div><div className="card"><div className="muted">Faculty Coordinators</div><div className="stat">{count("faculty_coordinator")}</div></div></div>
      <section className="card"><h2>Institution records</h2><div className="filters"><label>College<select value={college} onChange={e=>setCollege(e.target.value)}><option value="all">All colleges</option>{colleges.map(c=><option key={c}>{c}</option>)}</select></label></div><input type="search" placeholder="Search students, staff, email, college, course..." value={query} onChange={e=>setQuery(e.target.value)} /></section>
      <section className="card"><h2>HODs, Principals and Faculty Coordinators</h2><p className="small">Showing {filteredUsers.length} accounts</p><div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>College</th><th>Course</th><th>Branch / Assignments</th></tr></thead><tbody>{filteredUsers.map((u,i)=><tr key={u.uid||i}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.college||"—"}</td><td>{u.course||"—"}</td><td>{u.branch||u.assignments?.map((a:any)=>`${a.branch} ${a.year} ${a.semester}`).join(", ")||"—"}</td></tr>)}{!filteredUsers.length&&<tr><td colSpan={6}>No accounts found.</td></tr>}</tbody></table></div></section>
      <section className="card"><h2>Student records</h2><p className="small">Showing {filteredStudents.length} of {students.length} students</p><div className="tablewrap"><table><thead><tr><th>Roll No.</th><th>Student</th><th>Email</th><th>Mobile</th><th>College</th><th>Course</th><th>Branch</th><th>Year</th><th>Semester</th><th>Section</th><th>Attendance %</th><th>Project</th></tr></thead><tbody>{filteredStudents.map((s,i)=><tr key={s.recordId||i}><td>{s.rollNo}</td><td>{s.name}</td><td>{s.email}</td><td>{s.mobile}</td><td>{s.college}</td><td>{s.course}</td><td>{s.branch}</td><td>{s.year}</td><td>{s.semester}</td><td>{s.section}</td><td>{s.attendancePercentage}</td><td>{s.psName||s.projectStatus}</td></tr>)}{!filteredStudents.length&&<tr><td colSpan={12}>No student records found.</td></tr>}</tbody></table></div></section>
    </> : <section className="card">{error || "Loading Management dashboard..."}</section>}{error&&<p className="error">{error}</p>}
  </main>;
}
