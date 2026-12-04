"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";

import ReportsPanel from "@/components/ReportsPanel";
import ReportsAnalyticsPanel from "@/components/ReportsAnalyticsPanel";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";
import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";


function CountBarChart({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section className="analyticsChart">
      <h3>{title}</h3>
      {items.length ? (
        <div className="analyticsBars">
          {items.map((item) => (
            <div className="analyticsBarRow" key={item.label}>
              <span className="analyticsBarLabel" title={item.label}>{item.label}</span>
              <div className="analyticsBarTrack">
                <div className="analyticsBarFill" style={{ width: `${(item.value / max) * 100}%` }} />
              </div>
              <strong>{item.value.toLocaleString()}</strong>
            </div>
          ))}
        </div>
      ) : <p className="muted small">No student records available for this chart.</p>}
    </section>
  );
}

export default function ManagementDashboard() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [colleges, setColleges] = useState<string[]>([]);
  const [college, setCollege] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [usersPage, setUsersPage] = useState(1);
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
  const paginatedUsers = filteredUsers.slice((usersPage - 1) * TABLE_PAGE_SIZE, usersPage * TABLE_PAGE_SIZE);
  const groupStudents = (field: "college" | "branch" | "year") => {
    const grouped = new Map<string, number>();
    filteredStudents.forEach((student) => {
      const label = String(student[field] || "Unspecified").trim() || "Unspecified";
      grouped.set(label, (grouped.get(label) || 0) + 1);
    });
    return Array.from(grouped, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, undefined, { numeric: true }))
      .slice(0, field === "college" ? 12 : 10);
  };
  const studentsByCollege = useMemo(() => groupStudents("college"), [filteredStudents]);
  const studentsByBranch = useMemo(() => groupStudents("branch"), [filteredStudents]);
  const studentsByYear = useMemo(() => groupStudents("year"), [filteredStudents]);
  useEffect(() => { setUsersPage(1); }, [college, query]);
  async function logout() { await signOut(auth); router.replace("/"); }
  const count = (role: string) => users.filter(u => u.role === role).length;
  return <main className="shell">
<header className="top"><div><div className="brand">TalentFarm / Management</div><p className="muted">Institution-wide overview and records</p></div><button className="btn secondary" onClick={logout}>Logout</button></header>
    {ready ? <>
      <section className="card welcomeCard"><span className="eyebrow">MANAGEMENT WORKSPACE</span><h1>Welcome, Management</h1><p className="muted">Institution-wide overview and student information</p></section>
      <div className="grid"><div className="card"><div className="muted">Total students</div><div className="stat">{students.length}</div></div><div className="card"><div className="muted">Colleges</div><div className="stat">{colleges.length}</div></div><div className="card"><div className="muted">HODs</div><div className="stat">{count("hod")}</div></div><div className="card"><div className="muted">Principals</div><div className="stat">{count("principal")}</div></div><div className="card"><div className="muted">Faculty Coordinators</div><div className="stat">{count("faculty_coordinator")}</div></div></div>
      <section className="card reportsAnalytics">
        <div className="sectionHeading"><div><h2>Institution Analytics</h2><p className="muted">Student distribution from uploaded report records. Charts follow the selected college and search filters.</p></div><span className="rolePill">{filteredStudents.length.toLocaleString()} filtered students</span></div>
        <div className="analyticsGrid">
          <CountBarChart title="Students by College" items={studentsByCollege} />
          <CountBarChart title="Students by Branch" items={studentsByBranch} />
          <CountBarChart title="Students by Year" items={studentsByYear} />
        </div>
      </section>
      <ReportsAnalyticsPanel collegeFilter={college} />
      <section className="card"><h2>Institution records</h2><div className="filters"><label>College<select value={college} onChange={e=>setCollege(e.target.value)}><option value="all">All colleges</option>{colleges.map(c=><option key={c}>{c}</option>)}</select></label></div><input type="search" placeholder="Search students, staff, email, college, course..." value={query} onChange={e=>setQuery(e.target.value)} /></section>
      <section className="card"><h2>HODs, Principals and Faculty Coordinators</h2><p className="small">Showing {filteredUsers.length} accounts</p><div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>College</th><th>Course</th><th>Branch / Assignments</th></tr></thead><tbody>{paginatedUsers.map((u,i)=><tr key={u.uid||i}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.college||"—"}</td><td>{u.course||"—"}</td><td>{u.branch||u.assignments?.map((a:any)=>`${a.branch} ${a.year} ${a.semester}`).join(", ")||"—"}</td></tr>)}{!filteredUsers.length&&<tr><td colSpan={6}>No accounts found.</td></tr>}</tbody></table></div><TablePagination page={usersPage} totalItems={filteredUsers.length} onPageChange={setUsersPage} /></section>
    </> : <section className="card">{error || "Loading Management dashboard..."}</section>}{error&&<p className="error">{error}</p>}
        <UniqueStudentsPanel />
      <ReportsPanel />
    </main>;
}
