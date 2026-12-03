
"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";

function isScientificRollNumber(rollNo: any): boolean {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(rollNo ?? "").trim()
  );
}

export default function FacultyCoordinatorDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [year, setYear] = useState("all");
  const [section, setSection] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/");
        return;
      }

      try {
        const token = await user.getIdTokenResult(true);

        if (token.claims.role !== "faculty_coordinator") {
          router.replace("/");
          return;
        }

        const profileSnapshot = await get(
          ref(db, `users/${user.uid}`)
        );

        if (!profileSnapshot.exists()) {
          setError("Faculty Coordinator profile not found.");
          return;
        }

        const data = profileSnapshot.val();
        setProfile(data);

        const keys = Object.keys(token.claims.mappingKeys || {});

        if (!keys.length) {
          setStudents([]);
          return;
        }

        const results = await Promise.all(
          keys.map((key) => get(ref(db, `students/${key}`)))
        );

        const allRecords = results.flatMap((snapshot) =>
          snapshot.exists() ? Object.values(snapshot.val() || {}) : []
        );

        const uniqueRows = new Map<string, any>();

        allRecords.forEach((student: any) => {
          uniqueRows.set(
            String(
              student.recordId ||
                `${student.rollNo}-${student.name}-${student.branch}-${student.section}`
            ),
            student
          );
        });

        const visible = [...uniqueRows.values()].filter(
          (student: any) => !isScientificRollNumber(student.rollNo)
        );

        setStudents(visible);
      } catch (err: any) {
        setError(
          err.message || "Unable to load assigned student records."
        );
      }
    });

    return () => unsubscribe();
  }, [router]);

  const years = [
    ...new Set(
      students.map((student) => String(student.year || "")).filter(Boolean)
    ),
  ].sort();

  const sections = [
    ...new Set(
      students.map((student) => String(student.section || "")).filter(Boolean)
    ),
  ].sort();

  const filtered = students.filter((student) => {
    const matchesYear =
      year === "all" || String(student.year || "") === year;

    const matchesSection =
      section === "all" || String(student.section || "") === section;

    const matchesSearch =
      !search.trim() ||
      [
        student.rollNo,
        student.name,
        student.email,
        student.mobile,
        student.college,
        student.course,
        student.branch,
        student.year,
        student.semester,
        student.section,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search.trim().toLowerCase())
      );

    return matchesYear && matchesSection && matchesSearch;
  });

  async function handleLogout() {
    await signOut(auth);
    router.replace("/");
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <div className="brand">TalentFarm / Faculty Coordinator</div>
          <p className="muted">Assigned academic workspace</p>
        </div>

        <button
          type="button"
          className="btn secondary"
          onClick={handleLogout}
        >
          Logout
        </button>
      </header>

      {profile ? (
        <>
          <section className="card welcomeCard">
            <div>
              <span className="eyebrow">FACULTY COORDINATOR WORKSPACE</span>
              <h1>Welcome, {profile.name}</h1>
              <p className="muted">
                {profile.college} · {profile.course}
              </p>
              <p className="muted">{profile.email}</p>
            </div>

            <span className="rolePill">Faculty Coordinator</span>
          </section>

          <div className="grid">
            <section className="card">
              <div className="muted">Assigned Students</div>
              <div className="stat">{students.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Branches</div>
              <div className="stat">
                {profile.assignments?.length || 0}
              </div>
            </section>

            <section className="card">
              <div className="muted">Assigned Years</div>
              <div className="stat">{years.length}</div>
            </section>
          </div>

          <section className="card">
            <h2>My Assignments</h2>
            <p className="muted">
              Your registered branch, year, semester and section assignments.
            </p>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>Year</th>
                    <th>Semester</th>
                    <th>Sections</th>
                  </tr>
                </thead>

                <tbody>
                  {(profile.assignments || []).map(
                    (assignment: any, index: number) => (
                      <tr key={index}>
                        <td>{assignment.branch || "—"}</td>
                        <td>{assignment.year || "—"}</td>
                        <td>{assignment.semester || "All"}</td>
                        <td>
                          {assignment.sections?.length
                            ? assignment.sections.join(", ")
                            : "All available"}
                        </td>
                      </tr>
                    )
                  )}

                  {!profile.assignments?.length && (
                    <tr>
                      <td colSpan={4}>No assignments found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Assigned Student Records</h2>
            <p className="muted">
              Only student records within your assigned academic mappings
              are displayed.
            </p>

            <div className="filters">
              <label>
                Year
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                >
                  <option value="all">All Years</option>
                  {years.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Section
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                >
                  <option value="all">All Sections</option>
                  {sections.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setYear("all");
                  setSection("all");
                  setSearch("");
                }}
              >
                Clear Filters
              </button>
            </div>

            <input
              type="search"
              placeholder="Search by roll number, name, email, college, branch..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                margin: "14px 0",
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
                  </tr>
                </thead>

                <tbody>
                  {filtered.map((student: any, index: number) => (
                    <tr key={student.recordId || index}>
                      <td>{student.rollNo}</td>
                      <td>{student.name}</td>
                      <td>{student.email}</td>
                      <td>{student.mobile}</td>
                      <td>{student.college}</td>
                      <td>{student.course}</td>
                      <td>{student.branch}</td>
                      <td>{student.year}</td>
                      <td>{student.semester}</td>
                      <td>{student.section}</td>
                    </tr>
                  ))}

                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={10}>No student records found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          {error || "Loading your Faculty Coordinator workspace..."}
        </section>
      )}

      {error && (
        <p className="error">{error}</p>
      )}
    </main>
  );
}
