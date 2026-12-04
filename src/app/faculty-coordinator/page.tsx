
"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";
import ReportsPanel from "@/components/ReportsPanel";
import ReportsAnalyticsPanel from "@/components/ReportsAnalyticsPanel";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { get, ref } from "firebase/database";
import { useRouter } from "next/navigation";

type Assignment = {
  branch?: string;
  year?: string;
  semester?: string;
  section?: string;
  sections?: string[];
};

function isScientificRollNumber(rollNo: any): boolean {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(rollNo ?? "").trim()
  );
}

function normalize(value: any): string {
  return String(value ?? "").trim().toLowerCase();
}

function matchesAssignment(
  student: any,
  assignment: Assignment
): boolean {
  const branchMatch =
    !assignment.branch ||
    normalize(student.branch) === normalize(assignment.branch);

  const yearMatch =
    !assignment.year ||
    normalize(student.year) === normalize(assignment.year);

  const semesterMatch =
    !assignment.semester ||
    normalize(student.semester) === normalize(assignment.semester);

  const selectedSections = Array.isArray(assignment.sections)
    ? assignment.sections
    : assignment.section
      ? [assignment.section]
      : [];

  const sectionMatch =
    selectedSections.length === 0 ||
    selectedSections.some(
      (item) => normalize(item) === normalize(student.section)
    );

  return (
    branchMatch &&
    yearMatch &&
    semesterMatch &&
    sectionMatch
  );
}

export default function FacultyCoordinatorDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [year, setYear] = useState("all");
  const [semester, setSemester] = useState("all");
  const [section, setSection] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/");
        return;
      }

      try {
        setLoading(true);
        setError("");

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
          setLoading(false);
          return;
        }

        const data = profileSnapshot.val();
        setProfile(data);

        const mappingKeys = token.claims.mappingKeys || {};
        const keys = Object.keys(mappingKeys);

        if (!keys.length) {
          setStudents([]);
          setLoading(false);
          return;
        }

        const results = await Promise.all(
          keys.map((key) => get(ref(db, `students/${key}`)))
        );

        const allRecords = results.flatMap((snapshot) =>
          snapshot.exists()
            ? Object.values(snapshot.val() || {})
            : []
        );

        const uniqueRows = new Map<string, any>();

        allRecords.forEach((student: any) => {
          const recordKey = String(
            student.recordId ||
              `${student.rollNo}-${student.name}-${student.branch}-${student.section}`
          );

          uniqueRows.set(recordKey, student);
        });

        const assignments: Assignment[] = Array.isArray(data.assignments)
          ? data.assignments
          : [];

        // Keep only records matching saved coordinator assignments.
        const visible = [...uniqueRows.values()].filter(
          (student: any) => {
            if (isScientificRollNumber(student.rollNo)) {
              return false;
            }

            return (
              assignments.length > 0 &&
              assignments.some((assignment) =>
                matchesAssignment(student, assignment)
              )
            );
          }
        );

        setStudents(visible);
      } catch (err: any) {
        setError(
          err.message || "Unable to load assigned student records."
        );
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  const assignments: Assignment[] = Array.isArray(profile?.assignments)
    ? profile.assignments
    : [];

  // Academic options based on assigned student records.
  const years: string[] = useMemo(
    () =>
      [
        ...new Set<string>(
          students
            .map((student: any) => String(student.year || "").trim())
            .filter(Boolean)
        ),
      ].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students]
  );

  const semesters: string[] = useMemo(
    () =>
      [
        ...new Set<string>(
          students
            .map((student: any) => String(student.semester || "").trim())
            .filter(Boolean)
        ),
      ].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students]
  );

  // Sections explicitly assigned to this coordinator.
  const assignedSections: string[] = useMemo(
    () =>
      [
        ...new Set<string>(
          assignments
            .flatMap((assignment) =>
              Array.isArray(assignment.sections)
                ? assignment.sections
                : assignment.section
                  ? [assignment.section]
                  : []
            )
            .map((value) => String(value).trim())
            .filter(Boolean)
        ),
      ].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [profile]
  );

  // Show assigned sections; if assignments have no section restriction,
  // derive the options from the assigned student records.
  const sections: string[] = useMemo(() => {
    if (assignedSections.length > 0) {
      return assignedSections;
    }

    return [
      ...new Set<string>(
        students
          .map((student: any) => String(student.section || "").trim())
          .filter(Boolean)
      ),
    ].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [assignedSections, students]);

  const assignedYears: string[] = [
    ...new Set<string>(
      assignments
        .map((assignment) => String(assignment.year ?? "").trim())
        .filter(Boolean)
    ),
  ].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  const assignedBranches: string[] = [
    ...new Set<string>(
      assignments
        .map((assignment) => String(assignment.branch ?? "").trim())
        .filter(Boolean)
    ),
  ].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  // Combined Year + Semester + Section + Search filters.
  const filtered = students.filter((student: any) => {
    const matchesYear =
      year === "all" ||
      normalize(student.year) === normalize(year);

    const matchesSemester =
      semester === "all" ||
      normalize(student.semester) === normalize(semester);

    const matchesSection =
      section === "all" ||
      normalize(student.section) === normalize(section);

    const searchText = search.trim().toLowerCase();

    const matchesSearch =
      !searchText ||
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
          .includes(searchText)
      );

    return (
      matchesYear &&
      matchesSemester &&
      matchesSection &&
      matchesSearch
    );
  });

  async function handleLogout() {
    await signOut(auth);
    router.replace("/");
  }

  function resetFilters() {
    setYear("all");
    setSemester("all");
    setSection("all");
    setSearch("");
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <div className="brand">
            TalentFarm / Faculty Coordinator
          </div>

          <p className="muted">
            Assigned academic workspace
          </p>
        </div>

        <button
          type="button"
          className="btn secondary"
          onClick={handleLogout}
        >
          Logout
        </button>
      </header>

      {loading ? (
        <section className="card">
          Loading your Faculty Coordinator workspace...
        </section>
      ) : profile ? (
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

              <p className="muted">
                {profile.email}
              </p>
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
              <div className="stat">{assignedBranches.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Years</div>
              <div className="stat">{assignedYears.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Sections</div>
              <div className="stat">{assignedSections.length}</div>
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
                  {assignments.map((assignment, index) => (
                    <tr key={index}>
                      <td>{assignment.branch || "—"}</td>
                      <td>{assignment.year || "—"}</td>
                      <td>{assignment.semester || "All"}</td>
                      <td>
                        {Array.isArray(assignment.sections) &&
                        assignment.sections.length
                          ? assignment.sections.join(", ")
                          : assignment.section || "All available"}
                      </td>
                    </tr>
                  ))}

                  {!assignments.length && (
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

            <div className="filters">
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
              >
                <option value="all">All Years</option>

                {years.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
              >
                <option value="all">All Semesters</option>

                {semesters.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
              >
                <option value="all">All Assigned Sections</option>

                {sections.map((item) => (
                  <option key={item} value={item}>
                    Section {item}
                  </option>
                ))}
              </select>

              <input
                type="search"
                placeholder="Search students..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <button
                type="button"
                className="btn secondary"
                onClick={resetFilters}
              >
                Reset Filters
              </button>
            </div>

            <p className="muted">
              Showing {filtered.length} of {students.length} assigned students.
            </p>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Roll No.</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Branch</th>
                    <th>Year</th>
                    <th>Semester</th>
                    <th>Section</th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.map((student: any, index: number) => (
                    <tr
                      key={
                        student.recordId ||
                        student.rollNo ||
                        index
                      }
                    >
                      <td>{student.rollNo || "—"}</td>
                      <td>{student.name || "—"}</td>
                      <td>{student.email || "—"}</td>
                      <td>{student.branch || "—"}</td>
                      <td>{student.year || "—"}</td>
                      <td>{student.semester || "—"}</td>
                      <td>{student.section || "—"}</td>
                    </tr>
                  ))}

                  {!filtered.length && (
                    <tr>
                      <td colSpan={7}>
                        No student records found for these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          {error || "Faculty Coordinator profile not found."}
        </section>
      )}

      {error && <p className="error">{error}</p>}

      <ReportsAnalyticsPanel />
      <UniqueStudentsPanel />
      <ReportsPanel />
    </main>
  );
}
