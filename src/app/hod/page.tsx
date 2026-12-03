
"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";

// Detect scientific notation roll numbers
function isScientificRollNumber(rollNo: any): boolean {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(rollNo ?? "").trim()
  );
}

export default function FacultyDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [year, setYear] = useState("all");
  const [section, setSection] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          router.replace("/");
          return;
        }

        try {
          const token = await u.getIdTokenResult(true);
          const role = token.claims.role;

          if (role !== "hod" && role !== "faculty_coordinator") {
            router.replace("/");
            return;
          }

          const p = await get(ref(db, `users/${u.uid}`));

          if (!p.exists()) {
            setError("Profile not found.");
            return;
          }

          const data = p.val();
          setProfile(data);

          const keys = Object.keys(token.claims.mappingKeys || {});

          const results = await Promise.all(
            keys.map((k) => get(ref(db, `students/${k}`)))
          );

          const all = results.flatMap((s) =>
            s.exists() ? Object.values(s.val()) : []
          );

          const uniqueRows = new Map<string, any>();

          all.forEach((s: any) =>
            uniqueRows.set(
              String(
                s.recordId ||
                  `${s.rollNo}-${s.name}-${s.branch}-${s.section}`
              ),
              s
            )
          );

          // Hide scientific notation roll numbers.
          // Original Firebase records are not deleted.
          let visible = [...uniqueRows.values()].filter(
            (student: any) =>
              !isScientificRollNumber(student.rollNo)
          );

          // Faculty Coordinator mapping restriction
          if (role === "faculty_coordinator") {
            const allowed = new Set(keys);

            visible = visible.filter((s: any) =>
              allowed.has(
                [
                  s.college,
                  s.course,
                  s.branch,
                  s.year,
                  s.semester,
                  s.section,
                ]
                  .map((x: any) =>
                    encodeURIComponent(
                      String(x || "").trim()
                    ).replace(/\./g, "%2E")
                  )
                  .join("~")
              )
            );
          }

          setStudents(visible);
        } catch (e: any) {
          setError(
            e.message || "Unable to load assigned records."
          );
        }
      }),
    [router]
  );

  // Year filter options
  const years = [
    ...new Set(
      students
        .map((s) => String(s.year || ""))
        .filter(Boolean)
    ),
  ].sort();

  // Section filter options
  const sections = [
    ...new Set(
      students
        .map((s) => String(s.section || ""))
        .filter(Boolean)
    ),
  ].sort();

  // Search and dropdown filters
  const filtered = students.filter(
    (s) =>
      (year === "all" || String(s.year || "") === year) &&
      (section === "all" ||
        String(s.section || "") === section) &&
      (!search.trim() ||
        [
          s.rollNo,
          s.name,
          s.email,
          s.mobile,
          s.college,
          s.course,
          s.branch,
          s.year,
          s.semester,
          s.section,
        ].some((value) =>
          String(value ?? "")
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        ))
  );

  const roleLabel =
    profile?.role === "faculty_coordinator"
      ? "Faculty Coordinator"
      : "HOD";

  return (
    <main className="shell">
      <header className="top">
        <div>
          <div className="brand">
            TalentFarm / {roleLabel}
          </div>

          <p className="muted">
            Your assigned student workspace
          </p>
        </div>

        <button
          className="btn secondary"
          onClick={() => signOut(auth)}
        >
          Logout
        </button>
      </header>

      {profile ? (
        <>
          <section className="card welcomeCard">
            <div>
              <span className="eyebrow">
                FACULTY WORKSPACE
              </span>

              <h1>Welcome, {profile.name}</h1>

              <p className="muted">
                {profile.college} · {profile.course}
                {profile.branch ? ` · ${profile.branch}` : ""}
              </p>
            </div>

            <span className="rolePill">
              {roleLabel}
            </span>
          </section>

          <div className="grid">
            <div className="card">
              <div className="muted">
                Assigned students
              </div>

              <div className="stat">
                {students.length}
              </div>
            </div>

            <div className="card">
              <div className="muted">
                Assigned branches
              </div>

              <div className="stat">
                {profile.role === "hod"
                  ? 1
                  : profile.assignments?.length || 0}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="sectionHeading">
              <div>
                <h2>Student records</h2>

                <p className="muted">
                  Only records within your assigned academic
                  mapping are shown.
                </p>
              </div>

              <div className="filters">
                <label>
                  Year

                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                  >
                    <option value="all">All years</option>

                    {years.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Section

                  <select
                    value={section}
                    onChange={(e) =>
                      setSection(e.target.value)
                    }
                  >
                    <option value="all">
                      All sections
                    </option>

                    {sections.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  className="btn secondary"
                  onClick={() => {
                    setYear("all");
                    setSection("all");
                    setSearch("");
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <input
              type="search"
              aria-label="Search student records"
              placeholder="Search by roll number, name, email, mobile, college, course, branch, year, semester or section..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                margin: "8px 0 14px",
                padding: 12,
                border: "1px solid #cbd5e1",
                borderRadius: 10,
              }}
            />

            <p className="small">
              Showing {filtered.length} of {students.length} students
            </p>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Roll No</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Gender</th>
                    <th>Mobile</th>
                    <th>College</th>
                    <th>Course</th>
                    <th>Branch</th>
                    <th>Year</th>
                    <th>Semester</th>
                    <th>Section</th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.map((s: any, i: number) => (
                    <tr key={s.recordId || i}>
                      <td>{s.timestamp}</td>
                      <td>{s.rollNo}</td>
                      <td>{s.name}</td>
                      <td>{s.email}</td>
                      <td>{s.gender}</td>
                      <td>{s.mobile}</td>
                      <td>{s.college}</td>
                      <td>{s.course}</td>
                      <td>{s.branch}</td>
                      <td>{s.year}</td>
                      <td>{s.semester}</td>
                      <td>{s.section}</td>
                    </tr>
                  ))}

                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={12}>
                        No student records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {!students.length && (
              <p className="muted">
                No student records are available for your
                assigned mapping yet.
              </p>
            )}
          </section>
        </>
      ) : (
        <section className="card">
          {error || "Loading your workspace..."}
        </section>
      )}
    </main>
  );
}
