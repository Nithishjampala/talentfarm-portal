
"use client";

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

type Student = {
  recordId?: string;
  rollNo?: string;
  name?: string;
  email?: string;
  mobile?: string;
  college?: string;
  course?: string;
  branch?: string;
  year?: string;
  semester?: string;
  section?: string;
  [key: string]: any;
};

const normalize = (value: any) =>
  String(value ?? "").trim().toLowerCase();

const display = (value: any) =>
  String(value ?? "").trim() || "—";

function isScientificRollNumber(value: any) {
  return /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i.test(
    String(value ?? "").trim()
  );
}

function getSections(assignment: Assignment): string[] {
  if (Array.isArray(assignment.sections)) {
    return assignment.sections.map(String).filter(Boolean);
  }

  return assignment.section ? [assignment.section] : [];
}

function matchesAssignment(
  student: Student,
  assignment: Assignment
) {
  const branchMatch =
    !assignment.branch ||
    normalize(student.branch) === normalize(assignment.branch);

  const yearMatch =
    !assignment.year ||
    normalize(student.year) === normalize(assignment.year);

  const semesterMatch =
    !assignment.semester ||
    normalize(student.semester) === normalize(assignment.semester);

  const sections = getSections(assignment);

  const sectionMatch =
    sections.length === 0 ||
    sections.some(
      (section) =>
        normalize(section) === normalize(student.section)
    );

  return (
    branchMatch &&
    yearMatch &&
    semesterMatch &&
    sectionMatch
  );
}

/**
 * Email first, Roll No. only when email is unavailable.
 * Records without either identifier are kept separately.
 */
function getStudentIdentity(student: Student, index: number) {
  const email = normalize(student.email);

  if (email) return `email:${email}`;

  const rollNo = normalize(student.rollNo);

  if (rollNo && !isScientificRollNumber(rollNo)) {
    return `roll:${rollNo}`;
  }

  return `unidentified:${student.recordId || index}`;
}

/**
 * Merge missing details without replacing existing populated values.
 */
function mergeStudent(existing: Student, incoming: Student): Student {
  const merged = { ...existing };

  Object.entries(incoming).forEach(([key, value]) => {
    const current = merged[key];

    if (
      (current === undefined ||
        current === null ||
        String(current).trim() === "") &&
      value !== undefined &&
      value !== null &&
      String(value).trim() !== ""
    ) {
      merged[key] = value;
    }
  });

  return merged;
}

function uniqueStudents(records: Student[]): Student[] {
  const map = new Map<string, Student>();

  records.forEach((student, index) => {
    const identity = getStudentIdentity(student, index);

    if (map.has(identity)) {
      map.set(
        identity,
        mergeStudent(map.get(identity)!, student)
      );
    } else {
      map.set(identity, student);
    }
  });

  return [...map.values()];
}

function uniqueAssignments(items: Assignment[]): Assignment[] {
  const map = new Map<string, Assignment>();

  items.forEach((item) => {
    const sections = getSections(item)
      .map(normalize)
      .sort()
      .join(",");

    const key = [
      normalize(item.branch),
      normalize(item.year),
      normalize(item.semester),
      sections,
    ].join("|");

    if (!map.has(key)) map.set(key, item);
  });

  return [...map.values()];
}

export default function FacultyCoordinatorDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const [branch, setBranch] = useState("all");
  const [year, setYear] = useState("all");
  const [semester, setSemester] = useState("all");
  const [section, setSection] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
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
            setProfile(null);
            setStudents([]);
            return;
          }

          const data = profileSnapshot.val();
          setProfile(data);

          const assignments: Assignment[] = Array.isArray(
            data.assignments
          )
            ? data.assignments
            : [];

          const mappingKeys = token.claims.mappingKeys || {};
          const keys = Object.keys(mappingKeys);

          if (!keys.length || !assignments.length) {
            setStudents([]);
            return;
          }

          const snapshots = await Promise.all(
            keys.map((key) =>
              get(ref(db, `students/${key}`))
            )
          );

          const allRecords: Student[] = snapshots.flatMap(
            (snapshot) => {
              if (!snapshot.exists()) return [];

              const value = snapshot.val();

              return Object.values(value || {}) as Student[];
            }
          );

          // Remove invalid scientific-notation roll numbers.
          const validRecords = allRecords.filter(
            (student) =>
              !isScientificRollNumber(student.rollNo)
          );

          // First apply the coordinator's assignment scope.
          const assignedRecords = validRecords.filter(
            (student) =>
              assignments.some((assignment) =>
                matchesAssignment(student, assignment)
              )
          );

          // Then deduplicate the visible student records.
          const uniqueRecords = uniqueStudents(assignedRecords);

          setStudents(uniqueRecords);
        } catch (err: any) {
          console.error("Faculty Coordinator loading error:", err);
          setError(
            err.message ||
              "Unable to load assigned student records."
          );
        } finally {
          setLoading(false);
        }
      }
    );

    return () => unsubscribe();
  }, [router]);

  const assignments: Assignment[] = useMemo(
    () =>
      uniqueAssignments(
        Array.isArray(profile?.assignments)
          ? profile.assignments
          : []
      ),
    [profile]
  );

  const branches = useMemo(
    () =>
      [...new Set(
        assignments
          .map((item) => String(item.branch || "").trim())
          .filter(Boolean)
      )].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [assignments]
  );

  const years = useMemo(
    () =>
      [...new Set(
        students
          .map((item) => String(item.year || "").trim())
          .filter(Boolean)
      )].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students]
  );

  const semesters = useMemo(
    () =>
      [...new Set(
        students
          .filter(
            (item) =>
              branch === "all" ||
              normalize(item.branch) === normalize(branch)
          )
          .filter(
            (item) =>
              year === "all" ||
              normalize(item.year) === normalize(year)
          )
          .map((item) => String(item.semester || "").trim())
          .filter(Boolean)
      )].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students, branch, year]
  );

  const sections = useMemo(
    () =>
      [...new Set(
        students
          .filter(
            (item) =>
              branch === "all" ||
              normalize(item.branch) === normalize(branch)
          )
          .filter(
            (item) =>
              year === "all" ||
              normalize(item.year) === normalize(year)
          )
          .filter(
            (item) =>
              semester === "all" ||
              normalize(item.semester) === normalize(semester)
          )
          .map((item) => String(item.section || "").trim())
          .filter(Boolean)
      )].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students, branch, year, semester]
  );

  const filtered = useMemo(() => {
    const searchText = normalize(search);

    return students.filter((student) => {
      const branchMatch =
        branch === "all" ||
        normalize(student.branch) === normalize(branch);

      const yearMatch =
        year === "all" ||
        normalize(student.year) === normalize(year);

      const semesterMatch =
        semester === "all" ||
        normalize(student.semester) === normalize(semester);

      const sectionMatch =
        section === "all" ||
        normalize(student.section) === normalize(section);

      const searchMatch =
        !searchText ||
        [
          student.name,
          student.email,
          student.rollNo,
          student.mobile,
          student.college,
          student.course,
          student.branch,
          student.year,
          student.semester,
          student.section,
        ].some((value) =>
          normalize(value).includes(searchText)
        );

      return (
        branchMatch &&
        yearMatch &&
        semesterMatch &&
        sectionMatch &&
        searchMatch
      );
    });
  }, [
    students,
    branch,
    year,
    semester,
    section,
    search,
  ]);

  async function handleLogout() {
    await signOut(auth);
    router.replace("/");
  }

  function resetFilters() {
    setBranch("all");
    setYear("all");
    setSemester("all");
    setSection("all");
    setSearch("");
  }

  // Reset dependent filters when a parent filter changes.
  function changeBranch(value: string) {
    setBranch(value);
    setYear("all");
    setSemester("all");
    setSection("all");
  }

  function changeYear(value: string) {
    setYear(value);
    setSemester("all");
    setSection("all");
  }

  function changeSemester(value: string) {
    setSemester(value);
    setSection("all");
  }

  if (loading) {
    return (
      <main className="shell">
        <section className="card">
          Loading Faculty Coordinator workspace...
        </section>
      </main>
    );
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

      {error && (
        <section className="card error">
          {error}
        </section>
      )}

      {profile && (
        <>
          {/* Profile */}
          <section className="card welcomeCard">
            <div>
              <span className="eyebrow">
                FACULTY COORDINATOR WORKSPACE
              </span>

              <h1>Welcome, {display(profile.name)}</h1>

              <p className="muted">
                {display(profile.college)} · {display(profile.course)}
              </p>

              <p className="muted">
                {display(profile.email)}
              </p>
            </div>

            <span className="rolePill">
              Faculty Coordinator
            </span>
          </section>

          {/* Summary */}
          <div className="grid">
            <section className="card">
              <div className="muted">Assigned Students</div>
              <div className="stat">{students.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Branches</div>
              <div className="stat">{branches.length}</div>
            </section>

            <section className="card">
              <div className="muted">Assigned Years</div>
              <div className="stat">
                {new Set(
                  assignments.map((item) =>
                    normalize(item.year)
                  ).filter(Boolean)
                ).size}
              </div>
            </section>

            <section className="card">
              <div className="muted">Assigned Sections</div>
              <div className="stat">
                {new Set(
                  assignments.flatMap(getSections).map(normalize)
                ).size}
              </div>
            </section>
          </div>

          {/* Assignments */}
          <section className="card">
            <h2>My Assignments</h2>
            <p className="muted">
              Your registered academic assignments.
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
                  {assignments.map((item, index) => (
                    <tr key={index}>
                      <td>{display(item.branch)}</td>
                      <td>{display(item.year)}</td>
                      <td>{display(item.semester)}</td>
                      <td>
                        {getSections(item).length
                          ? getSections(item).join(", ")
                          : "All available"}
                      </td>
                    </tr>
                  ))}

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
          </section>

          {/* Student Records */}
          <section className="card">
            <h2>Assigned Student Records</h2>

            <p className="muted">
              Only unique students matching your assignments are displayed.
            </p>

            <div className="filters">
              <select
                value={branch}
                onChange={(e) => changeBranch(e.target.value)}
              >
                <option value="all">All Branches</option>
                {branches.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                value={year}
                onChange={(e) => changeYear(e.target.value)}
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
                onChange={(e) => changeSemester(e.target.value)}
              >
                <option value="all">All Semesters</option>
                {semesters.map((item) => (
                  <option key={item} value={item}>
                    Semester {item}
                  </option>
                ))}
              </select>

              <select
                value={section}
                onChange={(e) => setSection(e.target.value)}
              >
                <option value="all">All Sections</option>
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
              Showing {filtered.length} of {students.length} unique assigned students.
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
                  {filtered.map((student, index) => (
                    <tr
                      key={getStudentIdentity(student, index)}
                    >
                      <td>{display(student.rollNo)}</td>
                      <td>{display(student.name)}</td>
                      <td>{display(student.email)}</td>
                      <td>{display(student.branch)}</td>
                      <td>{display(student.year)}</td>
                      <td>{display(student.semester)}</td>
                      <td>{display(student.section)}</td>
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

          {/* Single analytics section */}
          <section className="card">
            <h2>Reports & Analytics</h2>
            <p className="muted">
              View report analytics for the available uploaded data.
            </p>

            <ReportsAnalyticsPanel />
          </section>
        </>
      )}
    </main>
  );
}
