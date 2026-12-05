"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";
import ReportsPanel from "@/components/ReportsPanel";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";

import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import {
  REPORT_CONFIG,
  type ReportType,
  validateReportHeaders,
} from "@/lib/report-config";

type Student = {
  recordId: string;
  timestamp: string;
  rollNo: string;
  name: string;
  email: string;
  mobile: string;
  gender: string;
  college: string;
  course: string;
  branch: string;
  year: string;
  semester: string;
  section: string;
  studentId: string;
  cohort: string;
  psId: string;
  psName: string;
  team: string;
  totalSessions: string;
  sessionsAttended: string;
  attendancePercentage: string;
  sessionTopic: string;
  sessionType: string;
  projectStatus: string;
  enrollmentDate: string;
};

const emptyStudent = (): Student => ({
  recordId: "",
  timestamp: "",
  rollNo: "",
  name: "",
  email: "",
  mobile: "",
  gender: "",
  college: "",
  course: "",
  branch: "General",
  year: "",
  semester: "",
  section: "",
  studentId: "",
  cohort: "",
  psId: "",
  psName: "",
  team: "",
  totalSessions: "",
  sessionsAttended: "",
  attendancePercentage: "",
  sessionTopic: "",
  sessionType: "",
  projectStatus: "",
  enrollmentDate: "",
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
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(value ?? "").trim()
  );
}

export default function Admin() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [staffPage, setStaffPage] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [reportType, setReportType] =
    useState<ReportType>("attendance");
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState<Student>(emptyStudent());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [staffFormOpen, setStaffFormOpen] = useState(false);
  const [editingStaffUid, setEditingStaffUid] = useState<string | null>(null);
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: "", email: "", password: "", role: "hod",
    college: "", course: "", branch: "", assignmentsText: "",
  });

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      if (!u) {
        router.replace("/");
        return;
      }

      try {
        const token = await u.getIdTokenResult(true);

        if (token.claims.role !== "admin") {
          router.replace("/");
          return;
        }

        setReady(true);
        await load();
      } catch (e: any) {
        setMsg(e.message || "Unable to verify admin access.");
      }
    });
  }, [router]);

  async function load() {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error("Please login again.");

    const [usersSnapshot, token] = await Promise.all([
      get(ref(db, "users")),
      currentUser.getIdToken(),
    ]);

    const directoryResponse = await fetch("/api/admin/unique-students", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const directoryData = await directoryResponse.json();
    if (!directoryResponse.ok) {
      throw new Error(directoryData.error || "Unable to load report-based student directory.");
    }

    const users = usersSnapshot.val() || {};
    const list: Student[] = (Array.isArray(directoryData.students) ? directoryData.students : [])
      .map((item: any) => ({
        ...emptyStudent(),
        ...item,
        recordId: String(item.key || item.recordId || ""),
      } as Student));

    setStudents(list);
    setStaff(
      Object.values(users).filter((x: any) =>
        ["hod", "faculty_coordinator", "other", "principal"].includes(x?.role)
      )
    );
    setStaffPage(1);
    setStaffPage(1);
  }

  async function callApi(action: string, payload: any) {
    const token = await auth.currentUser!.getIdToken();

    const response = await fetch("/api/admin/students", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action,
        ...payload,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Request failed.");
    }

    return data;
  }

  function startAdd() {
    setEditing(null);

    setForm({
      ...emptyStudent(),
      recordId: `manual_${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
    });

    setMsg("");
  }

  function startEdit(student: Student) {
    setEditing(student);
    setForm({
      ...emptyStudent(),
      ...student,
    });
    setMsg("");
  }

  async function saveStudent(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");

    try {
      if (
        !form.rollNo ||
        !form.name ||
        !form.college ||
        !form.course ||
        !form.year
      ) {
        throw new Error(
          "Roll No, Name, College, Course and Year are required."
        );
      }

      const student = {
        ...form,
        branch: form.branch.trim() || "General",
      };

      await callApi(
        editing ? "update" : "create",
        editing
          ? { oldStudent: editing, student }
          : { student }
      );

      setMsg(
        editing
          ? "Student information updated successfully."
          : "Student added successfully."
      );

      setForm(emptyStudent());
      setEditing(null);

      await load();
    } catch (e: any) {
      setMsg(e.message || "Unable to save student.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteStudent(student: Student) {
    if (
      !window.confirm(
        `Delete student ${student.name} (${student.rollNo})? This cannot be undone.`
      )
    ) {
      return;
    }

    try {
      await callApi("delete", { student });

      setMsg("Student deleted successfully.");
      await load();
    } catch (e: any) {
      setMsg(e.message || "Unable to delete student.");
    }
  }

  async function callStaffApi(action: "create" | "update" | "delete", payload: any) {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error("Please login again.");
    const token = await currentUser.getIdToken();
    const response = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Staff operation failed.");
    return data;
  }

  function startAddStaff() {
    setEditingStaffUid(null);
    setStaffForm({ name: "", email: "", password: "", role: "hod", college: "", course: "", branch: "", assignmentsText: "" });
    setStaffFormOpen(true);
    setMsg("");
  }

  function startEditStaff(person: any) {
    setEditingStaffUid(String(person.uid));
    const lines = Array.isArray(person.assignments)
      ? person.assignments.map((a: any) => [a.branch || "", a.year || "", a.semester || "", Array.isArray(a.sections) ? a.sections.join(",") : ""].join(" | ")).join("\n")
      : "";
    setStaffForm({
      name: String(person.name || ""), email: String(person.email || ""), password: "",
      role: String(person.role || "hod"), college: String(person.college || ""),
      course: String(person.course || ""), branch: String(person.branch || ""), assignmentsText: lines,
    });
    setStaffFormOpen(true);
    setMsg("");
  }

  async function saveStaff(e: FormEvent) {
    e.preventDefault();
    setStaffSaving(true);
    setMsg("");
    try {
      const assignments = staffForm.assignmentsText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
        const [branch = "", year = "", semester = "", sections = ""] = line.split("|").map((part) => part.trim());
        return { branch, year, semester, sections: sections.split(",").map((part) => part.trim()).filter(Boolean) };
      });
      if (!staffForm.name.trim() || !staffForm.email.trim() || !staffForm.college.trim()) throw new Error("Name, email and college are required.");
      if (!editingStaffUid && staffForm.password.length < 10) throw new Error("New staff password must contain at least 10 characters.");
      if (staffForm.role === "hod" && (!staffForm.course.trim() || !staffForm.branch.trim())) throw new Error("For HOD, enter course and branch.");
      if (staffForm.role === "faculty_coordinator" && (!staffForm.course.trim() || !assignments.length)) throw new Error("For Faculty Coordinator, enter course and at least one assignment.");
      await callStaffApi(editingStaffUid ? "update" : "create", {
        uid: editingStaffUid, name: staffForm.name.trim(), email: staffForm.email.trim(), password: staffForm.password,
        role: staffForm.role, college: staffForm.college.trim(), course: staffForm.course.trim(), branch: staffForm.branch.trim(), assignments,
      });
      setMsg(editingStaffUid ? "Staff account updated successfully." : "Staff account created successfully.");
      setStaffFormOpen(false);
      setEditingStaffUid(null);
      await load();
    } catch (error: any) {
      setMsg(error.message || "Unable to save staff account.");
    } finally {
      setStaffSaving(false);
    }
  }

  async function deleteStaff(person: any) {
    if (!window.confirm(`Delete ${person.role} account for ${person.name} (${person.email})? This removes the Firebase Authentication account and its profile.`)) return;
    try {
      await callStaffApi("delete", { uid: person.uid });
      setMsg("Staff account deleted successfully.");
      await load();
    } catch (error: any) {
      setMsg(error.message || "Unable to delete staff account.");
    }
  }

  function downloadReportTemplate() {
    const headers = [...REPORT_CONFIG[reportType].headers];

    const sheet = XLSX.utils.aoa_to_sheet([headers]);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, sheet, "Report");

    XLSX.writeFile(
      workbook,
      `TalentFarm_${reportType}_Template.xlsx`
    );
  }

  // Validate the complete Excel schema before sending data to Firebase.
  async function upload() {
    if (!file) {
      setMsg("Please choose an Excel file.");
      return;
    }

    setUploading(true);
    setMsg(
      `Validating ${REPORT_CONFIG[reportType].label} Excel format...`
    );

    try {
      const wb = XLSX.read(await file.arrayBuffer(), {
        cellDates: true,
      });

      const sheetName = wb.SheetNames[0];

      if (!sheetName) {
        throw new Error("Excel workbook has no worksheet.");
      }

      const sheet = wb.Sheets[sheetName];

      const headerRows = XLSX.utils.sheet_to_json<unknown[]>(
        sheet,
        {
          header: 1,
          range: 0,
          blankrows: false,
          defval: "",
        }
      );

      const headers = (headerRows[0] || []).map(cellText);

      const headerError = validateReportHeaders(
        reportType,
        headers
      );

      if (headerError) {
        throw new Error(
          `${headerError} No data was uploaded.`
        );
      }

      const rows =
        XLSX.utils.sheet_to_json<Record<string, unknown>>(
          sheet,
          {
            defval: "",
            raw: false,
            range: 0,
          }
        ).filter((row) =>
          Object.values(row).some(
            (value) => cellText(value) !== ""
          )
        );

      if (!rows.length) {
        throw new Error("Excel sheet has no report records.");
      }

      if (rows.length > 4000) {
        throw new Error("Maximum 4,000 rows per upload.");
      }

      const required = REPORT_CONFIG[reportType].required;

      const invalidIndex = rows.findIndex((row) =>
        required.some((field) => {
          const key = Object.keys(row).find(
            (k) =>
              normalizeHeader(k) === normalizeHeader(field)
          );

          return !key || !cellText(row[key]);
        })
      );

      if (invalidIndex >= 0) {
        throw new Error(
          `Row ${invalidIndex + 2} is missing a required value (${required.join(
            ", "
          )}). No data was uploaded.`
        );
      }

      // Preserve the original Excel column names.
      const normalizedRows = rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            cellText(value),
          ])
        )
      );

      const token = await auth.currentUser!.getIdToken();

      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reportType,
          headers,
          rows: normalizedRows,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Import failed.");
      }

      setMsg(
        `Successfully imported ${data.count} ${REPORT_CONFIG[reportType].label} records.`
      );

      setFile(null);
      await load();
    } catch (e: any) {
      setMsg(e.message || "Excel import failed.");
    } finally {
      setUploading(false);
    }
  }

  const cleanStudents = students.filter(
    (s) => !isScientificRollNumber(s.rollNo)
  );

  const visible = cleanStudents.filter((s) =>
    [
      s.rollNo,
      s.name,
      s.email,
      s.college,
      s.course,
      s.branch,
      s.cohort,
      s.psId,
      s.psName,
      s.team,
      s.projectStatus,
    ].some((v) =>
      String(v || "")
        .toLowerCase()
        .includes(query.toLowerCase())
    )
  );

  const field = (
    key: keyof Student,
    label: string,
    required = false
  ) => (
    <label className="field" key={key}>
      {label}
      {required ? " *" : ""}

      <input
        value={String(form[key] ?? "")}
        required={required}
        onChange={(e) =>
          setForm((old) => ({
            ...old,
            [key]: e.target.value,
          }))
        }
      />
    </label>
  );

  const paginatedStaff = staff.slice(
    (staffPage - 1) * TABLE_PAGE_SIZE,
    staffPage * TABLE_PAGE_SIZE
  );

  if (!ready) {
    return (
      <main className="shell">
        Checking admin access...
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <div className="brand">TalentFarm / Admin</div>
          <p className="muted">
            Manage student records and faculty registrations.
          </p>
        </div>

        <div className="row">
          <button
            className="btn secondary"
            onClick={() =>
              router.push("/admin/management")
            }
          >
            Create Management Account
          </button>

          <button
            className="btn secondary"
            onClick={() => signOut(auth)}
          >
            Logout
          </button>
        </div>
      </header>

      <div className="grid">
        <div className="card">
          <div className="muted">Registered staff</div>
          <div className="stat">{staff.length}</div>
        </div>
      </div>

      {/* Excel Report Upload */}
      <section className="card">
        <h2>1. Upload Excel Report</h2>

        <p className="muted">
          Select the report type first. The uploaded workbook
          must match that report's exact column format.
          Wrong formats are rejected before Firebase is updated.
        </p>

        <label className="field">
          Report Type

          <select
            value={reportType}
            onChange={(e) => {
              setReportType(e.target.value as ReportType);
              setFile(null);
              setMsg("");
            }}
          >
            {Object.entries(REPORT_CONFIG).map(
              ([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              )
            )}
          </select>
        </label>

        <p className="small">
          <strong>Required columns:</strong>{" "}
          {REPORT_CONFIG[reportType].headers.join(" | ")}
        </p>

        <button
          className="btn secondary"
          type="button"
          onClick={downloadReportTemplate}
        >
          Download {REPORT_CONFIG[reportType].label} Template
        </button>

        <div style={{ marginTop: 14 }}>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) =>
              setFile(e.target.files?.[0] || null)
            }
          />

          {file && (
            <p className="small">
              Selected: {file.name}
            </p>
          )}

          <button
            className="btn"
            onClick={upload}
            disabled={uploading || !file}
          >
            {uploading
              ? "Validating & Uploading..."
              : `Upload ${REPORT_CONFIG[reportType].label}`}
          </button>
        </div>

        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
      </section>

      {/* Faculty and Staff */}
      <section className="card">
        <h2>2. Faculty & Staff Registrations</h2>

        <p className="muted">
          Add, edit or delete HOD, Principal and Faculty Coordinator accounts.
        </p>

        <button className="btn" type="button" onClick={startAddStaff}>
          + Add HOD / Principal / Faculty Coordinator
        </button>

        {staffFormOpen && (
          <form className="card" onSubmit={saveStaff} style={{ marginTop: 16 }}>
            <h3>{editingStaffUid ? "Edit Staff Account" : "Create Staff Account"}</h3>
            <div className="grid">
              <label className="field">Name *
                <input required value={staffForm.name} onChange={(e) => setStaffForm((v) => ({ ...v, name: e.target.value }))} />
              </label>
              <label className="field">Email *
                <input required type="email" value={staffForm.email} onChange={(e) => setStaffForm((v) => ({ ...v, email: e.target.value }))} />
              </label>
              <label className="field">{editingStaffUid ? "New Password (optional)" : "Password (minimum 10 characters) *"}
                <input type="password" minLength={editingStaffUid ? undefined : 10} required={!editingStaffUid} value={staffForm.password} onChange={(e) => setStaffForm((v) => ({ ...v, password: e.target.value }))} />
              </label>
              <label className="field">Role *
                <select value={staffForm.role} onChange={(e) => setStaffForm((v) => ({ ...v, role: e.target.value }))}>
                  <option value="hod">HOD</option>
                  <option value="principal">Principal</option>
                  <option value="faculty_coordinator">Faculty Coordinator</option>
                </select>
              </label>
              <label className="field">College *
                <input required value={staffForm.college} onChange={(e) => setStaffForm((v) => ({ ...v, college: e.target.value }))} />
              </label>
              {staffForm.role !== "principal" && (
                <label className="field">Course *
                  <input required value={staffForm.course} onChange={(e) => setStaffForm((v) => ({ ...v, course: e.target.value }))} />
                </label>
              )}
              {staffForm.role === "hod" && (
                <label className="field">Branch *
                  <input required value={staffForm.branch} onChange={(e) => setStaffForm((v) => ({ ...v, branch: e.target.value }))} />
                </label>
              )}
            </div>
            {staffForm.role === "faculty_coordinator" && (
              <label className="field">Assignments * (one per line: Branch | Year | Semester | Sections comma-separated)
                <textarea rows={4} required value={staffForm.assignmentsText} onChange={(e) => setStaffForm((v) => ({ ...v, assignmentsText: e.target.value }))} placeholder={"ECE | 2nd Year | 1st Semester | A,B\nCSE | 3rd Year | 2nd Semester | A"} />
              </label>
            )}
            <p className="small">For Principal, only College is required. For HOD, provide Course and Branch. For Faculty Coordinator, add each academic assignment on a separate line.</p>
            <div className="row">
              <button className="btn" type="submit" disabled={staffSaving}>{staffSaving ? "Saving..." : editingStaffUid ? "Save Changes" : "Create Account"}</button>
              <button className="btn secondary" type="button" onClick={() => setStaffFormOpen(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>College</th>
                <th>Course</th>
                <th>Branch / Assignments</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {paginatedStaff.map((h, i) => (
                <tr key={i}>
                  <td>{h.name}</td>
                  <td>{h.email}</td>
                  <td>
                    {h.role === "faculty_coordinator"
                      ? "Faculty Coordinator"
                      : h.role === "hod"
                      ? "HOD"
                      : h.role === "principal"
                      ? "Principal"
                      : "Other"}
                  </td>
                  <td>{h.college || "—"}</td>
                  <td>{h.course || "—"}</td>
                  <td>
                    {h.branch || h.assignments?.map((a: any) => a.branch).join(", ") || "—"}
                  </td>
                  <td>
                    {["hod", "principal", "faculty_coordinator"].includes(h.role) ? (
                      <div className="row">
                        <button className="btn secondary" type="button" onClick={() => startEditStaff(h)}>Edit</button>
                        <button className="btn secondary" type="button" onClick={() => deleteStaff(h)}>Delete</button>
                      </div>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePagination page={staffPage} totalItems={staff.length} onPageChange={setStaffPage} />
      </section>

      {/* Student Records from all four uploaded reports */}
      <UniqueStudentsPanel />
      <ReportsPanel />

      {msg && (
        <p
          className={
            msg.includes("Successfully") ||
            msg.includes("successfully")
              ? "success"
              : msg.includes("Validating")
              ? "muted"
              : "error"
          }
        >
          {msg}
        </p>
      )}
    </main>
  );
}
