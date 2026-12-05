 "use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { REPORT_CONFIG, type ReportType } from "@/lib/report-config";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";

type Student = {
  key: string; name: string; email: string; rollNo: string; college: string;
  course: string; branch: string; year: string; semester: string; section: string;
  reports: string[];
};
type FormStudent = Omit<Student, "key" | "reports">;
const TYPES = Object.keys(REPORT_CONFIG) as ReportType[];
const emptyForm = (): FormStudent => ({
  name:"", email:"", rollNo:"", college:"", course:"", branch:"",
  year:"", semester:"", section:""
});
function value(row: Record<string, any>, aliases: string[]) {
  const wanted = aliases.map(x => x.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const key = Object.keys(row).find(k => wanted.includes(k.toLowerCase().replace(/[^a-z0-9]/g, "")));
  return key ? String(row[key] ?? "").trim() : "";
}
function identity(row: Record<string, any>) {
  const email = value(row, ["Email", "Learner Email"]).toLowerCase();
  const roll = value(row, ["Roll No.", "Roll No", "Roll Number"]).toLowerCase();
  return email || (roll ? `roll:${roll}` : "");
}
function normalizeStudent(row: any): FormStudent {
  return {
    name: row.name || "", email: row.email || "", rollNo: row.rollNo || "",
    college: row.college || "", course: row.course || "", branch: row.branch || "",
    year: row.year || "", semester: row.semester || "", section: row.section || ""
  };
}

export default function UniqueStudentsPanel() {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [reportFilter, setReportFilter] = useState("all");
  const [isAdmin, setIsAdmin] = useState(false);
  const [modal, setModal] = useState(false);
  const [editingKey, setEditingKey] = useState("");
  const [form, setForm] = useState<FormStudent>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);

  async function api(action: string, payload: any = {}) {
    const user = auth.currentUser;
    if (!user) throw new Error("Please login again.");
    const token = await user.getIdToken();
    const res = await fetch("/api/admin/unique-students", {
      method: action === "load" ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(action === "load" ? {} : { body: JSON.stringify({ action, ...payload }) }),
      cache: "no-store"
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Student operation failed.");
    return data;
  }

  async function load() {
    const user = auth.currentUser;
    if (!user) { setError("Please login again."); return; }
    setLoading(true); setError("");
    try {
      const tokenResult = await user.getIdTokenResult(true);
      const admin = tokenResult.claims.role === "admin";
      setIsAdmin(admin);
      const result = await api("load");
      const rows: Student[] = (result.students || []).map((s: any) => ({
        key: String(s.key || ""),
        name: String(s.name || ""),
        email: String(s.email || ""),
        rollNo: String(s.rollNo || ""),
        college: String(s.college || ""),
        course: String(s.course || ""),
        branch: String(s.branch || ""),
        year: String(s.year || ""),
        semester: String(s.semester || ""),
        section: String(s.section || ""),
        reports: Array.isArray(s.reports) ? s.reports : []
      }));
      setStudents(rows);
    } catch (e: any) { setError(e.message || "Unable to load student data."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => { if (user) void load(); });
    return () => unsubscribe();
  }, []);

  const filtered = useMemo(() => students.filter(s =>
    (reportFilter === "all" || s.reports.includes(reportFilter)) &&
    (!search.trim() || [s.name,s.email,s.rollNo,s.college,s.course,s.branch,s.year,s.semester,s.section]
      .some(v => v.toLowerCase().includes(search.trim().toLowerCase())))
  ), [students, search, reportFilter]);

  const paginatedStudents = filtered.slice(
    (page - 1) * TABLE_PAGE_SIZE,
    page * TABLE_PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [search, reportFilter]);

  function startAdd() { setEditingKey(""); setForm(emptyForm()); setModal(true); }
  function startEdit(s: Student) { setEditingKey(s.key); setForm(normalizeStudent(s)); setModal(true); }
  async function save(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError("");
    try {
      if (!form.name.trim() || !form.email.trim() && !form.rollNo.trim() || !form.college.trim())
        throw new Error("Name, College and either Email or Roll No. are required.");
      await api(editingKey ? "update" : "create", { oldKey: editingKey, student: form });
      setModal(false); await load();
    } catch (e: any) { setError(e.message || "Unable to save student."); }
    finally { setSaving(false); }
  }
  async function remove(s: Student) {
    if (!window.confirm(`Hide ${s.name} (${s.rollNo || s.email}) from the Student Directory? Original Excel report data will remain unchanged.`)) return;
    try { await api("delete", { key: s.key }); await load(); }
    catch (e: any) { setError(e.message || "Unable to delete student."); }
  }

  return <section className="card">
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><h2>3. Student Records</h2><p className="muted">Student information is combined from all uploaded Excel reports and saved Admin changes. Duplicate students are merged by email; Roll No. is used only when email is missing.</p></div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {isAdmin && <button className="btn" onClick={startAdd}>+ Add Student</button>}
        <button className="btn secondary" onClick={load} disabled={loading}>{loading ? "Refreshing..." : "Refresh students"}</button>
      </div>
    </div>
    <div className="grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",marginTop:12}}>
      <div><div className="muted">Students</div><div className="stat">{students.length}</div></div>
      <div><div className="muted">Showing</div><div className="stat">{filtered.length}</div></div>
    </div>
    <div style={{display:"flex",gap:12,flexWrap:"wrap",margin:"14px 0"}}>
      <input type="search" placeholder="Search name, email, roll number, college..." value={search} onChange={e=>setSearch(e.target.value)} />
      <select value={reportFilter} onChange={e=>setReportFilter(e.target.value)}>
        <option value="all">All reports</option>
        {TYPES.map(t=><option key={t} value={REPORT_CONFIG[t].label}>{REPORT_CONFIG[t].label}</option>)}
      </select>
    </div>
    {error && <p role="alert" style={{color:"#b42318"}}>{error}</p>}
    {loading && !students.length ? <p className="muted">Loading student data...</p> :
      <div className="tablewrap"><table><thead><tr>
        <th>S.No.</th><th>Student</th><th>Email</th><th>Roll No.</th><th>College</th><th>Course</th><th>Branch</th><th>Year</th><th>Semester</th><th>Section</th><th>Available in reports</th>{isAdmin && <th>Actions</th>}
      </tr></thead><tbody>
        {paginatedStudents.map((s,i)=><tr key={s.key} onClick={()=>router.push(`/student?key=${encodeURIComponent(s.key)}`)} style={{cursor:"pointer"}} title="Click to view complete student profile"><td>{(page - 1) * TABLE_PAGE_SIZE + i + 1}</td><td>{s.name || "—"}</td><td>{s.email || "—"}</td><td>{s.rollNo || "—"}</td><td>{s.college || "—"}</td><td>{s.course || "—"}</td><td>{s.branch || "—"}</td><td>{s.year || "—"}</td><td>{s.semester || "—"}</td><td>{s.section || "—"}</td><td>{s.reports.join(", ")}</td>{isAdmin && <td><button className="btn secondary" onClick={e=>{e.stopPropagation();startEdit(s)}}>Edit</button> <button className="btn secondary" onClick={e=>{e.stopPropagation();void remove(s)}}>Delete</button></td>}</tr>)}
        {!filtered.length && <tr><td colSpan={isAdmin ? 12 : 11}>No student records found in the uploaded reports.</td></tr>}
      </tbody></table></div>}
    {!loading && <TablePagination page={page} totalItems={filtered.length} onPageChange={setPage} />}
    {modal && <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.55)",zIndex:1000,display:"grid",placeItems:"center",padding:16}}>
      <form className="card" onSubmit={save} style={{width:"min(760px,100%)",maxHeight:"90vh",overflowY:"auto",background:"var(--card,#fff)"}}>
        <h2>{editingKey ? "Edit Student" : "Add Student"}</h2>
        <p className="muted">Changes are saved separately from uploaded Excel reports.</p>
        <div className="grid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))"}}>
          {(["name","email","rollNo","college","course","branch","year","semester","section"] as (keyof FormStudent)[]).map(k=><label className="field" key={k}>{({name:"Student Name",email:"Email",rollNo:"Roll No.",college:"College",course:"Course",branch:"Branch",year:"Year",semester:"Semester",section:"Section"} as any)[k]}{(k==="name"||k==="college")?" *":""}<input value={form[k]} required={k==="name"||k==="college"} onChange={e=>setForm(old=>({...old,[k]:e.target.value}))}/></label>)}
        </div>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:16}}>
          <button type="button" className="btn secondary" onClick={()=>setModal(false)} disabled={saving}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? "Saving..." : "Save Student"}</button>
        </div>
      </form>
    </div>}
  </section>;
}
