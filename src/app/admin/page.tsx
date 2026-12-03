"use client";

import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";

type Student = {
  recordId: string; timestamp: string; rollNo: string; name: string;
  email: string; mobile: string; gender: string; college: string;
  course: string; branch: string; year: string; semester: string;
  section: string; studentId: string; cohort: string; psId: string;
  psName: string; team: string; totalSessions: string;
  sessionsAttended: string; attendancePercentage: string;
  sessionTopic: string; sessionType: string; projectStatus: string;
  enrollmentDate: string; feedback: string; feedbackRating: string;
  feedbackSubmittedDate: string;
};

const emptyStudent = (): Student => ({
  recordId: "", timestamp: "", rollNo: "", name: "", email: "",
  mobile: "", gender: "", college: "", course: "", branch: "General",
  year: "", semester: "", section: "", studentId: "", cohort: "",
  psId: "", psName: "", team: "", totalSessions: "",
  sessionsAttended: "", attendancePercentage: "", sessionTopic: "",
  sessionType: "", projectStatus: "", enrollmentDate: "", feedback: "",
  feedbackRating: "", feedbackSubmittedDate: "",
});

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}
function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}
function isScientificRollNumber(value: unknown): boolean {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(String(value ?? "").trim());
}

export default function Admin() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState<Student>(emptyStudent());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (!u) { router.replace("/"); return; }
    try {
      const token = await u.getIdTokenResult(true);
      if (token.claims.role !== "admin") { router.replace("/"); return; }
      setReady(true);
      await load();
    } catch (e: any) { setMsg(e.message || "Unable to verify admin access."); }
  }), [router]);

  async function load() {
    const [s, u] = await Promise.all([get(ref(db, "students")), get(ref(db, "users"))]);
    const tree = s.val() || {};
    const users = u.val() || {};
    const list: Student[] = [];
    Object.values(tree).forEach((group: any) =>
      Object.values(group || {}).forEach((item: any) =>
        list.push({ ...emptyStudent(), ...item } as Student)
      )
    );
    setStudents(list);
    setStaff(Object.values(users).filter((x: any) =>
      ["hod", "faculty_coordinator", "other", "principal"].includes(x?.role)
    ));
  }

  async function callApi(action: string, payload: any) {
    const token = await auth.currentUser!.getIdToken();
    const response = await fetch("/api/admin/students", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  function startAdd() {
    setEditing(null);
    setForm({ ...emptyStudent(), recordId: `manual_${crypto.randomUUID()}`, timestamp: new Date().toISOString() });
    setMsg("");
  }
  function startEdit(student: Student) {
    setEditing(student); setForm({ ...emptyStudent(), ...student }); setMsg("");
  }

  async function saveStudent(e: FormEvent) {
    e.preventDefault(); setSaving(true); setMsg("");
    try {
      if (!form.rollNo || !form.name || !form.college || !form.course || !form.year)
        throw new Error("Roll No, Name, College, Course and Year are required.");
      const student = { ...form, branch: form.branch.trim() || "General" };
      await callApi(editing ? "update" : "create",
        editing ? { oldStudent: editing, student } : { student });
      setMsg(editing ? "Student information updated successfully." : "Student added successfully.");
      setForm(emptyStudent()); setEditing(null); await load();
    } catch (e: any) { setMsg(e.message || "Unable to save student."); }
    finally { setSaving(false); }
  }

  async function deleteStudent(student: Student) {
    if (!window.confirm(`Delete student ${student.name} (${student.rollNo})? This cannot be undone.`)) return;
    try { await callApi("delete", { student }); setMsg("Student deleted successfully."); await load(); }
    catch (e: any) { setMsg(e.message || "Unable to delete student."); }
  }

  // STRICT TEMPLATE: only the first worksheet "TalentFarm Master Data" is imported.
  // Header matching ignores spaces and punctuation, but uses the supplied template's field names.
  async function upload() {
    if (!file) { setMsg("Choose the TalentFarm Master Data Excel file."); return; }
    setUploading(true); setMsg("Validating TalentFarm Master Data format...");
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const sheet = wb.Sheets["TalentFarm Master Data"];
      if (!sheet) throw new Error('Wrong Excel format. The first sheet must be named "TalentFarm Master Data".');

      const officialHeaders = [
        "Student", "Email", "Roll No.", "ID", "College", "Course", "Branch",
        "Section", "Year", "Semester", "Mobile", "Gender", "Cohort", "PS ID",
        "PS Name", "Team", "Total Sessions", "Sessions Attended",
        "Att % by Sessions", "Session Topic", "Session Type", "Status",
        "Enrollment Date", "Feedback", "Rating", "Feedback Submitted Date"
      ];
      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1, range: 0, blankrows: false, defval: ""
      });
      const actualHeaders = (headerRows[0] || []).map(v => cellText(v));
      const sameHeaders = actualHeaders.length === officialHeaders.length &&
        officialHeaders.every((heading, index) => actualHeaders[index] === heading);
      if (!sameHeaders) {
        throw new Error("Wrong Excel format. Use the official TalentFarm Master Data template with all 26 field titles in the same order. Do not rename, remove, reorder or add columns.");
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "", raw: false, range: 0
      }).filter(row => Object.values(row).some(value => cellText(value) !== ""));
      if (!rawRows.length) throw new Error("TalentFarm Master Data sheet has no student records.");

      const headerMap = new Map<string, string>();
      officialHeaders.forEach(h => headerMap.set(normalizeHeader(h), h));
      const required = ["Student", "Roll No.", "College", "Course", "Year"];
      const missing = required.filter(h => !headerMap.has(normalizeHeader(h)));
      if (missing.length) {
        throw new Error(`Wrong Excel format. Missing columns: ${missing.join(", ")}. Use the official TalentFarm Master Data template.`);
      }
      if (rawRows.length > 4000) throw new Error("Maximum 4,000 rows per upload.");

      const read = (row: Record<string, unknown>, heading: string) => {
        const actual = headerMap.get(normalizeHeader(heading));
        return actual ? cellText(row[actual]) : "";
      };

      const normalized: Student[] = rawRows.map((r, index) => {
        const rollNo = read(r, "Roll No.");
        const name = read(r, "Student");
        const email = read(r, "Email");
        const key = (rollNo || email || `row${index + 2}`).replace(/[^a-zA-Z0-9_-]/g, "_");
        return {
          ...emptyStudent(),
          recordId: `master_${key}`,
          timestamp: new Date().toISOString(),
          rollNo, name, email,
          studentId: read(r, "ID"),
          college: read(r, "College"),
          course: read(r, "Course"),
          branch: read(r, "Branch") || "General",
          section: read(r, "Section"),
          year: read(r, "Year"),
          semester: read(r, "Semester"),
          mobile: read(r, "Mobile"),
          gender: read(r, "Gender"),
          cohort: read(r, "Cohort"),
          psId: read(r, "PS ID"),
          psName: read(r, "PS Name"),
          team: read(r, "Team"),
          totalSessions: read(r, "Total Sessions"),
          sessionsAttended: read(r, "Sessions Attended"),
          attendancePercentage: read(r, "Att % by Sessions"),
          sessionTopic: read(r, "Session Topic"),
          sessionType: read(r, "Session Type"),
          projectStatus: read(r, "Status"),
          enrollmentDate: read(r, "Enrollment Date"),
          feedback: read(r, "Feedback"),
          feedbackRating: read(r, "Rating"),
          feedbackSubmittedDate: read(r, "Feedback Submitted Date"),
        };
      });

      const invalid = normalized.find(s => !s.rollNo || !s.name || !s.college || !s.course || !s.year);
      if (invalid) throw new Error("A row is missing Roll No., Student, College, Course or Year. Fill all required fields.");

      const token = await auth.currentUser!.getIdToken();
      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ students: normalized }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setMsg(`Successfully imported ${data.count} TalentFarm Master Data records.`);
      setFile(null);
      await load();
    } catch (e: any) { setMsg(e.message || "Excel import failed."); }
    finally { setUploading(false); }
  }

  const cleanStudents = students.filter(s => !isScientificRollNumber(s.rollNo));
  const visible = cleanStudents.filter(s =>
    [s.rollNo, s.name, s.email, s.college, s.course, s.branch, s.cohort, s.psId, s.psName, s.team, s.projectStatus, s.feedback]
      .some(v => String(v || "").toLowerCase().includes(query.toLowerCase()))
  );

  const field = (key: keyof Student, label: string, required = false) => (
    <label className="field" key={key}>{label}{required ? " *" : ""}
      <input value={String(form[key] ?? "")} required={required}
        onChange={e => setForm(old => ({ ...old, [key]: e.target.value }))} />
    </label>
  );

  if (!ready) return <main className="shell">Checking admin access...</main>;

  return (
    <main className="shell">
      <header className="top">
        <div><div className="brand">TalentFarm / Admin</div>
          <p className="muted">Manage student records and faculty registrations.</p></div>
        <div className="row"><button className="btn secondary" onClick={() => router.push("/admin/management")}>Create Management Account</button><button className="btn secondary" onClick={() => signOut(auth)}>Logout</button></div>
      </header>

      <div className="grid">
        <div className="card"><div className="muted">Total students</div><div className="stat">{cleanStudents.length}</div></div>
        <div className="card"><div className="muted">Registered staff</div><div className="stat">{staff.length}</div></div>
      </div>

      <section className="card">
        <h2>1. Upload TalentFarm Master Data Excel</h2>
        <p className="muted">
          Upload only the official workbook. The "TalentFarm Master Data" sheet must contain all 26 field titles
          in the exact same order as the downloaded template. Other Excel formats are rejected.
        </p>
        <p className="small">
          All 26 field titles must match the downloaded template exactly and remain in the same order.
          Required fields: Student, Roll No., College, Course and Year. Email is optional.
        </p>
        <a className="btn secondary" href="/TalentFarm_Merged_Excel_Sample.xlsx" download>
          Download TalentFarm Master Data Template
        </a>
        <div style={{ marginTop: 14 }}>
          <input type="file" accept=".xlsx,.xls"
            onChange={e => setFile(e.target.files?.[0] || null)} />
          {file && <p className="small">Selected: {file.name}</p>}
          <button className="btn" onClick={upload} disabled={uploading || !file}>
            {uploading ? "Validating & Uploading..." : "Upload Master Data Excel"}
          </button>
        </div>
      </section>

      <section className="card">
        <h2>2. Faculty & Staff Registrations</h2>
        <p className="muted">HODs, Principals, Faculty Coordinators and Other staff accounts.</p>
        <div className="tablewrap"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>College</th><th>Course</th><th>Branch / Assignments</th></tr></thead>
          <tbody>{staff.map((h, i) => <tr key={i}>
            <td>{h.name}</td><td>{h.email}</td>
            <td>{h.role === "faculty_coordinator" ? "Faculty Coordinator" : h.role === "hod" ? "HOD" : h.role === "principal" ? "Principal" : "Other"}</td>
            <td>{h.college || "—"}</td><td>{h.course || "—"}</td>
            <td>{h.branch || h.assignments?.map((a: any) => a.branch).join(", ") || "—"}</td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><h2>3. Student Records</h2><p className="muted">Add new students, edit existing information or delete records.</p></div>
          <button className="btn" onClick={startAdd}>+ Add Student</button>
        </div>
        <input aria-label="Search students" placeholder="Search by roll number, name, email, college, course or branch..."
          value={query} onChange={e => setQuery(e.target.value)}
          style={{ width: "100%", margin: "14px 0", padding: 12, border: "1px solid #d1d5db", borderRadius: 8 }} />
        {editing !== null || form.recordId ? <form onSubmit={saveStudent} className="card" style={{ background: "#f8fafc", marginBottom: 18 }}>
          <h3>{editing ? "Edit Student" : "Add Student"}</h3>
          <h4>Student Details</h4>
          <div className="formGrid">
            {field("rollNo", "Roll No.", true)}{field("name", "Student", true)}
            {field("email", "Email")}{field("studentId", "ID")}
            {field("college", "College", true)}{field("course", "Course", true)}
            {field("branch", "Branch", true)}{field("section", "Section")}
            {field("year", "Year", true)}{field("semester", "Semester")}
            {field("mobile", "Mobile")}{field("gender", "Gender")}
          </div>

          <h4 style={{ marginTop: 20 }}>Cohort & Project Details</h4>
          <div className="formGrid">
            {field("cohort", "Cohort")}{field("psId", "PS ID")}
            {field("psName", "PS Name")}{field("team", "Team")}
            {field("projectStatus", "Status")}{field("enrollmentDate", "Enrollment Date")}
          </div>

          <h4 style={{ marginTop: 20 }}>Session & Attendance Details</h4>
          <div className="formGrid">
            {field("totalSessions", "Total Sessions")}{field("sessionsAttended", "Sessions Attended")}
            {field("attendancePercentage", "Att % by Sessions")}{field("sessionTopic", "Session Topic")}
            {field("sessionType", "Session Type")}
          </div>

          <h4 style={{ marginTop: 20 }}>Feedback Details</h4>
          <div className="formGrid">
            {field("feedback", "Feedback")}{field("feedbackRating", "Rating")}
            {field("feedbackSubmittedDate", "Feedback Submitted Date")}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button className="btn" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save Changes" : "Add Student"}</button>
            <button className="btn secondary" type="button" onClick={() => { setEditing(null); setForm(emptyStudent()); }}>Cancel</button>
          </div>
        </form> : null}
        <p className="small">Showing {visible.length} of {cleanStudents.length} students.</p>
        <div className="tablewrap"><table>
          <thead><tr>
            <th>Roll No.</th><th>Student</th><th>Email</th><th>ID</th><th>Mobile</th>
            <th>College</th><th>Course</th><th>Branch</th><th>Section</th><th>Year</th><th>Semester</th>
            <th>Cohort</th><th>PS ID</th><th>PS Name</th><th>Team</th>
            <th>Total Sessions</th><th>Sessions Attended</th><th>Att % by Sessions</th>
            <th>Session Topic</th><th>Session Type</th><th>Status</th><th>Enrollment Date</th>
            <th>Feedback</th><th>Rating</th><th>Feedback Submitted Date</th><th>Actions</th>
          </tr></thead>
          <tbody>{visible.map((s, i) => <tr key={`${s.recordId}-${i}`}>
            <td>{s.rollNo}</td><td>{s.name}</td><td>{s.email}</td><td>{s.studentId}</td><td>{s.mobile}</td>
            <td>{s.college}</td><td>{s.course}</td><td>{s.branch || "General"}</td>
            <td>{s.section}</td><td>{s.year}</td><td>{s.semester}</td>
            <td>{s.cohort}</td><td>{s.psId}</td><td>{s.psName}</td><td>{s.team}</td>
            <td>{s.totalSessions}</td><td>{s.sessionsAttended}</td><td>{s.attendancePercentage}</td>
            <td>{s.sessionTopic}</td><td>{s.sessionType}</td><td>{s.projectStatus}</td><td>{s.enrollmentDate}</td>
            <td>{s.feedback}</td><td>{s.feedbackRating}</td><td>{s.feedbackSubmittedDate}</td>
            <td><div style={{ display: "flex", gap: 6 }}>
              <button className="btn secondary" onClick={() => startEdit(s)}>Edit</button>
              <button className="btn danger" onClick={() => deleteStudent(s)}>Delete</button>
            </div></td>
          </tr>)}{visible.length === 0 && <tr><td colSpan={26}>No student records found.</td></tr>}</tbody>
        </table></div>
      </section>

      {msg && <p className={msg.includes("Successfully") || msg.includes("successfully") ? "success" : msg.includes("Validating") ? "muted" : "error"}>{msg}</p>}
    </main>
  );
}
