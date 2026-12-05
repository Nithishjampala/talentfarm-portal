
"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";
import ReportsPanel from "@/components/ReportsPanel";
import ReportsAnalyticsPanel from "@/components/ReportsAnalyticsPanel";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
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
  const [assignmentsPage, setAssignmentsPage] = useState(1);
  const [studentsPage, setStudentsPage] = useState(1);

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

        const response = await fetch("/api/admin/unique-students", {
          headers: {
            Authorization: `Bearer ${await user.getIdToken()}`,
          },
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load assigned report records."
          );
        }

        setProfile(
          data.profile || {
            name: user.displayName || "",
            email: user.email || "",
            role: "faculty_coordinator",
            assignments: [],
          }
        );

        const rows = Array.isArray(data.students) ? data.students : [];

        setStudents(
          rows.filter(
            (student: any) =>
              !isScientificRollNumber(student.rollNo)
          )
        );
      } catch (err: any) {
        setError(
          err.message || "Unable to load assigned student records."
        );
      }
    });

    return () => unsubscribe();
  }, [router]);

  // Available years from assigned student records.
  const years: string[] = Array.from(
    new Set<string>(
      students
        .map((student: any) => String(student.year ?? "").trim())
        .filter((value: string) => Boolean(value))
    )
  ).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  // Available sections from assigned student records.
  const sections: string[] = Array.from(
    new Set<string>(
      students
        .map((student: any) => String(student.section ?? "").trim())
        .filter((value: string) => Boolean(value))
    )
  ).sort((a, b) => a.localeCompare(b));

  // Assignment summaries come from saved coordinator assignments.
  const assignments: any[] = Array.isArray(profile?.assignments)
    ? profile.assignments
    : [];

  const assignedYears: string[] = Array.from(
    new Set<string>(
      assignments
        .map((assignment: any) =>
          String(assignment.year ?? "").trim()
        )
        .filter((value: string) => Boolean(value))
    )
  ).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  const assignedBranches: string[] = Array.from(
    new Set<string>(
      assignments
        .map((assignment: any) =>
          String(assignment.branch ?? "").trim()
        )
        .filter((value: string) => Boolean(value))
    )
  ).sort((a, b) => a.localeCompare(b));

  // Apply dashboard filters.
  const filtered = students.filter((student: any) => {
    const matchesYear =
      year === "all" || String(student.year || "") === year;

    const matchesSection =
      section === "all" ||
      String(student.section || "") === section;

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

  const paginatedAssignments = assignments.slice(
    (assignmentsPage - 1) * TABLE_PAGE_SIZE,
    assignmentsPage * TABLE_PAGE_SIZE
  );
  const paginatedStudents = filtered.slice(
    (studentsPage - 1) * TABLE_PAGE_SIZE,
    studentsPage * TABLE_PAGE_SIZE
  );

  useEffect(() => {
    setStudentsPage(1);
  }, [year, section, search]);

  async function handleLogout() {
    await signOut(auth);
    router.replace("/");
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <div className="brand">
            TalentFarm / Faculty Coordinator
          </div>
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
              <span className="eyebrow">
                FACULTY COORDINATOR WORKSPACE
              </span>

              <h1>Welcome, {profile.name}</h1>

              <p className="muted">
                {profile.college} · {profile.course}
              </p>

              <p className="muted">{profile.email}</p>
            </div>

            <span className="rolePill">
              Faculty Coordinator
            </span>
          </section>

          <div className="grid">
            <section className="card">
              <div className="muted">Assigned Students</div>
              <div className="stat">{students.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Branches</div>
              <div className="stat">
                {assignedBranches.length}
              </div>
            </section>

            <section className="card">
              <div className="muted">Assigned Years</div>
              <div className="stat">
                {assignedYears.length}
              </div>
            </section>
          </div>

          <section className="card">
            <h2>My Assignments</h2>

            <p className="muted">
              Your registered branch, year, semester and section
              assignments.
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
                  {paginatedAssignments.map(
                    (assignment: any, index: number) => (
                      <tr key={index}>
                        <td>{assignment.branch || "—"}</td>
                        <td>{assignment.year || "—"}</td>
                        <td>{assignment.semester || "All"}</td>
                        <td>
                          {Array.isArray(assignment.sections) &&
                          assignment.sections.length
                            ? assignment.sections.join(", ")
                            : "All available"}
                        </td>
                      </tr>
                    )
                  )}

                  {!assignments.length && (
                    <tr>
                      <td colSpan={4}>
                        No assignments found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination page={assignmentsPage} totalItems={assignments.length} onPageChange={setAssignmentsPage} />
          </section>

          <section className="card">
            <h2>Student Records</h2>

            <div className="filters">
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

              <input
                type="search"
                placeholder="Search students..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <p className="muted">
              Showing {filtered.length} of {students.length} students
            </p>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Roll No.</th>
                    <th>Branch</th>
                    <th>Year</th>
                    <th>Semester</th>
                    <th>Section</th>
                  </tr>
                </thead>

                <tbody>
                  {paginatedStudents.map((student: any, index: number) => (
                    <tr key={student.key || index} onClick={() => router.push(`/student?key=${encodeURIComponent(String(student.key || student.email || (student.rollNo ? `roll:${student.rollNo}` : "")) )}`)} style={{ cursor: "pointer" }} title="Click to view complete student profile">
                      <td>{student.name || "—"}</td>
                      <td>{student.email || "—"}</td>
                      <td>{student.rollNo || "—"}</td>
                      <td>{student.branch || "—"}</td>
                      <td>{student.year || "—"}</td>
                      <td>{student.semester || "—"}</td>
                      <td>{student.section || "—"}</td>
                    </tr>
                  ))}

                  {!filtered.length && (
                    <tr>
                      <td colSpan={7}>
                        No matching student records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination page={studentsPage} totalItems={filtered.length} onPageChange={setStudentsPage} />
          </section>
        </>
      ) : (
        <section className="card">
          {error || "Loading your Faculty Coordinator workspace..."}
        </section>
      )}

      {error && <p className="error">{error}</p>}

      <ReportsAnalyticsPanel yearFilter={year} sectionFilter={section} hideFilters />
      <UniqueStudentsPanel />
      <ReportsPanel />
    </main>
  );
}
