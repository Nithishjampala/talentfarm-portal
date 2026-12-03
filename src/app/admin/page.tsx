
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";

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
});

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

// Detect scientific notation roll numbers
function isScientificRollNumber(rollNo: any): boolean {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(rollNo ?? "").trim()
  );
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

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          router.replace("/");
          return;
        }

        try {
          const t = await u.getIdTokenResult(true);

          if (t.claims.role !== "admin") {
            router.replace("/");
            return;
          }

          setReady(true);
          await load();
        } catch (e: any) {
          setMsg(e.message || "Unable to verify admin access.");
        }
      }),
    [router]
  );

  async function load() {
    const [s, u] = await Promise.all([
      get(ref(db, "students")),
      get(ref(db, "users")),
    ]);

    const tree = s.val() || {};
    const users = u.val() || {};

    const list: Student[] = [];

    Object.values(tree).forEach((group: any) =>
      Object.values(group || {}).forEach((item: any) =>
        list.push(item as Student)
      )
    );

    setStudents(list);

    setStaff(
      Object.values(users).filter((x: any) =>
        ["hod", "faculty_coordinator", "other"].includes(x?.role)
      )
    );
  }

  async function callApi(action: string, payload: any) {
    const token = await auth.currentUser!.getIdToken();

    const response = await fetch("/api/admin/students", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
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
    setForm({ ...emptyStudent(), ...student });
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

  async function upload() {
    if (!file) {
      setMsg("Choose an Excel file.");
      return;
    }

    setMsg("Reading Excel...");

    try {
      const buf = await file.arrayBuffer();

      const wb = XLSX.read(buf, { cellDates: true });

      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(
        wb.Sheets[wb.SheetNames[0]],
        { defval: "", raw: true }
      );

      const normalized: Student[] = rows.map((r, index) => ({
        recordId: `row_${String(index + 2).padStart(6, "0")}_${cellText(
          r["Roll No"] ?? r.rollNo ?? "unknown"
        ).replace(/[^a-zA-Z0-9_-]/g, "_")}`,

        timestamp: cellText(r["Timestamp"] ?? r.timestamp ?? ""),

        rollNo: cellText(
          r.rollNo ?? r["Roll No"] ?? r["Roll Number"] ?? ""
        ),

        name: cellText(
          r.name ?? r["Student Name"] ?? r["Name"] ?? ""
        ),

        email: cellText(
          r.email ?? r["Email ID"] ?? r["Email"] ?? ""
        ),

        mobile: cellText(
          r.mobile ?? r["Mobile Number"] ?? r["Mobile"] ?? ""
        ),

        gender: cellText(r.gender ?? r["Gender"] ?? ""),

        college: cellText(r.college ?? r["College"] ?? ""),

        course: cellText(r.course ?? r["Course"] ?? "B.Tech"),

        branch:
          cellText(r.branch ?? r["Branch"] ?? "General") ||
          "General",

        year: cellText(r.year ?? r["Year"] ?? ""),

        semester: cellText(r.semester ?? r["Semester"] ?? ""),

        section: cellText(r.section ?? r["Section"] ?? ""),
      }));

      if (
        normalized.some(
          (s) =>
            !s.rollNo ||
            !s.name ||
            !s.college ||
            !s.course ||
            !s.year
        )
      ) {
        setMsg(
          "Required columns: Roll No, Name, College, Course and Year."
        );
        return;
      }

      const token = await auth.currentUser!.getIdToken();

      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ students: normalized }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Import failed");
      }

      setMsg(`Imported ${data.count} student records.`);

      await load();
    } catch (e: any) {
      setMsg(e.message || "Excel import failed.");
    }
  }

  // Hide scientific notation roll numbers from Admin Dashboard
  // Records remain unchanged in Firebase.
  const cleanStudents = students.filter(
    (student) => !isScientificRollNumber(student.rollNo)
  );

  // Search only among visible student records
  const visible = cleanStudents.filter((s) =>
    [
      s.rollNo,
      s.name,
      s.email,
      s.college,
      s.course,
      s.branch,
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
        value={form[key]}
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

  if (!ready) {
    return <main className="shell">Checking admin access...</main>;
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

        <button
          className="btn secondary"
          onClick={() => signOut(auth)}
        >
          Logout
        </button>
      </header>

      <div className="grid">
        <div className="card">
          <div className="muted">Total students</div>
          <div className="stat">{cleanStudents.length}</div>
        </div>

        <div className="card">
          <div className="muted">Registered staff</div>
          <div className="stat">{staff.length}</div>
        </div>
      </div>

      <section className="card">
        <h2>1. Upload Student Excel</h2>

        <p className="muted">
          Upload .xlsx or .xls. Required columns: Roll No, Name,
          College, Course and Year. Branch defaults to General when
          blank.
        </p>

        <input
          type="file"
          accept=".xlsx,.xls"
          onChange={(e) =>
            setFile(e.target.files?.[0] || null)
          }
        />

        <button className="btn" onClick={upload}>
          Upload Excel
        </button>
      </section>

      <section className="card">
        <h2>2. Faculty & Staff Registrations</h2>

        <p className="muted">
          HODs, Faculty Coordinators and Other staff accounts.
        </p>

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
              </tr>
            </thead>

            <tbody>
              {staff.map((h, i) => (
                <tr key={i}>
                  <td>{h.name}</td>
                  <td>{h.email}</td>

                  <td>
                    {h.role === "faculty_coordinator"
                      ? "Faculty Coordinator"
                      : h.role === "hod"
                      ? "HOD"
                      : "Other"}
                  </td>

                  <td>{h.college || "—"}</td>
                  <td>{h.course || "—"}</td>

                  <td>
                    {h.branch ||
                      h.assignments
                        ?.map((a: any) => a.branch)
                        .join(", ") ||
                      "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2>3. Student Records</h2>

            <p className="muted">
              Add new students, edit existing information or delete
              records.
            </p>
          </div>

          <button className="btn" onClick={startAdd}>
            + Add Student
          </button>
        </div>

        <input
          aria-label="Search students"
          placeholder="Search by roll number, name, email, college, course or branch..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{
            width: "100%",
            margin: "14px 0",
            padding: 12,
            border: "1px solid #d1d5db",
            borderRadius: 8,
          }}
        />

        {editing !== null || form.recordId ? (
          <form
            onSubmit={saveStudent}
            className="card"
            style={{
              background: "#f8fafc",
              marginBottom: 18,
            }}
          >
            <h3>{editing ? "Edit Student" : "Add Student"}</h3>

            <div className="formGrid">
              {field("rollNo", "Roll Number", true)}
              {field("name", "Student Name", true)}
              {field("email", "Email")}
              {field("mobile", "Mobile Number")}
              {field("gender", "Gender")}
              {field("college", "College", true)}
              {field("course", "Course", true)}
              {field("branch", "Branch", true)}
              {field("year", "Year", true)}
              {field("semester", "Semester")}
              {field("section", "Section")}
              {field("timestamp", "Timestamp")}
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                marginTop: 14,
              }}
            >
              <button
                className="btn"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editing
                  ? "Save Changes"
                  : "Add Student"}
              </button>

              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setForm(emptyStudent());
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        <p className="small">
          Showing {visible.length} of {cleanStudents.length} students.
        </p>

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Roll No</th>
                <th>Name</th>
                <th>Email</th>
                <th>Mobile</th>
                <th>College</th>
                <th>Course</th>
                <th>Branch</th>
                <th>Year</th>
                <th>Semester</th>
                <th>Section</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {visible.map((s, i) => (
                <tr key={`${s.recordId}-${i}`}>
                  <td>{s.rollNo}</td>
                  <td>{s.name}</td>
                  <td>{s.email}</td>
                  <td>{s.mobile}</td>
                  <td>{s.college}</td>
                  <td>{s.course}</td>
                  <td>{s.branch || "General"}</td>
                  <td>{s.year}</td>
                  <td>{s.semester}</td>
                  <td>{s.section}</td>

                  <td>
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                      }}
                    >
                      <button
                        className="btn secondary"
                        onClick={() => startEdit(s)}
                      >
                        Edit
                      </button>

                      <button
                        className="btn danger"
                        onClick={() => deleteStudent(s)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {visible.length === 0 && (
                <tr>
                  <td colSpan={11}>
                    No student records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {msg && (
        <p
          className={
            msg.includes("successfully") ||
            msg.includes("Imported")
              ? "success"
              : "error"
          }
        >
          {msg}
        </p>
      )}
    </main>
  );
}
