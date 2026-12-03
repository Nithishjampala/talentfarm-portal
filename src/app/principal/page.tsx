"use client";
import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";

export default function PrincipalDashboard() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) { router.replace("/"); return; }
      try {
        const token = await user.getIdTokenResult(true);
        if (token.claims.role !== "principal") { router.replace("/"); return; }
        const response = await fetch("/api/principal/data", { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load Principal dashboard.");
        setProfile(data.profile); setStudents(data.students || []); setStaff(data.staff || []);
      } catch (e: any) { setError(e.message || "Unable to load dashboard."); }
    });
    return () => unsubscribe();
  }, [router]);
  const years = useMemo(() => [...new Set(students.map(s => String(s.year || "")).filter(Boolean))].sort(), [students]);
  const filtered = students.filter(s => (year === "all" || String(s.year || "") === year) && (!search.trim() || [s.rollNo,s.name,s.email,s.course,s.branch,s.year,s.section].some(v => String(v || "").toLowerCase().includes(search.toLowerCase()))));
  async function logout() { await signOut(auth); router.replace("/"); }
  return <main className="shell">
    <header className="top"><div><div className="brand">TalentFarm / Principal</div><p className="muted">College academic overview</p></div><button className="btn secondary" onClick={logout}>Logout</button></header>
    {profile ? <>
      <section className="card welcomeCard"><div><span className="eyebrow">PRINCIPAL WORKSPACE</span><h1>Welcome, {profile.name}</h1><p className="muted">{profile.college} · {profile.email}</p></div><span className="rolePill">Principal</span></section>
      <div className="grid"><div className="card"><div className="muted">College students</div><div className="stat">{students.length}</div></div><div className="card"><div className="muted">HODs</div><div className="stat">{staff.filter(x=>x.role==="hod").length}</div></div><div className="card"><div className="muted">Faculty Coordinators</div><div className="stat">{staff.filter(x=>x.role==="faculty_coordinator").length}</div></div></div>
      <section className="card"><h2>College staff</h2><div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Course</th><th>Branch</th></tr></thead><tbody>{staff.map((u,i)=><tr key={u.uid||i}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.course||"—"}</td><td>{u.branch||u.assignments?.map((a:any)=>a.branch).join(", ")||"—"}</td></tr>)}{!staff.length&&<tr><td colSpan={5}>No staff records found.</td></tr>}</tbody></table></div></section>
      <section className="card"><h2>College student records</h2><div className="filters"><label>Year<select value={year} onChange={e=>setYear(e.target.value)}><option value="all">All years</option>{years.map(y=><option key={y}>{y}</option>)}</select></label></div><input type="search" placeholder="Search by roll number, name, email, course, branch..." value={search} onChange={e=>setSearch(e.target.value)} /><p className="small">Showing {filtered.length} of {students.length} students</p><div className="tablewrap"><table><thead><tr><th>Roll No.</th><th>Student</th><th>Email</th><th>Course</th><th>Branch</th><th>Year</th><th>Semester</th><th>Section</th><th>Attendance %</th><th>Project</th></tr></thead><tbody>{filtered.map((s,i)=><tr key={s.recordId||i}><td>{s.rollNo}</td><td>{s.name}</td><td>{s.email}</td><td>{s.course}</td><td>{s.branch}</td><td>{s.year}</td><td>{s.semester}</td><td>{s.section}</td><td>{s.attendancePercentage}</td><td>{s.psName||s.projectStatus}</td></tr>)}{!filtered.length&&<tr><td colSpan={10}>No student records found.</td></tr>}</tbody></table></div></section>
    </> : <section className="card">{error || "Loading Principal dashboard..."}</section>}
    {error&&<p className="error">{error}</p>}
  </main>;
}
