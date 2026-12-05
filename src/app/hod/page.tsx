"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";

import ReportsPanel from "@/components/ReportsPanel";
import ReportsAnalyticsPanel from "@/components/ReportsAnalyticsPanel";


import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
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
  const [semester, setSemester] = useState("all");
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

          const profileResponse = await fetch("/api/admin/unique-students", {
            headers: { Authorization: `Bearer ${await u.getIdToken()}` },
            cache: "no-store",
          });
          const directoryData = await profileResponse.json();
          if (!profileResponse.ok) {
            throw new Error(directoryData.error || "Unable to load report-based student records.");
          }
          setProfile(directoryData.profile || { role, name: u.displayName || "", email: u.email || "" });
          const rows = Array.isArray(directoryData.students) ? directoryData.students : [];
          setStudents(rows.filter((student: any) =>
            !isScientificRollNumber(student.rollNo)
          ));
        } catch (e: any) {
          setError(
            e.message || "Unable to load assigned records."
          );
        }
      }),
    [router]
  );

  const years = Array.from(new Set(students.map((student: any) => String(student.year || "").trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const semesters = Array.from(new Set(students.map((student: any) => String(student.semester || "").trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  // Search and dropdown filters
  const filtered = students.filter(
    (s) =>
      (year === "all" || String(s.year || "") === year) &&
      (semester === "all" || String(s.semester || "") === semester) &&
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
                <h2>Academic Filters</h2>
                <p className="muted">Select year and semester to update the report charts.</p>
              </div>
              <div className="analyticsFilters">
                <select aria-label="Filter by year" value={year} onChange={(e) => setYear(e.target.value)}>
                  <option value="all">All Years</option>
                  {years.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
                <select aria-label="Filter by semester" value={semester} onChange={(e) => setSemester(e.target.value)}>
                  <option value="all">All Semesters</option>
                  {semesters.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          {error || "Loading your workspace..."}
        </section>
      )}
          <ReportsAnalyticsPanel yearFilter={year} semesterFilter={semester} hideFilters />
      <UniqueStudentsPanel />
      <ReportsPanel />
    </main>
  );
}
