"use client";

import UniqueStudentsPanel from "@/components/UniqueStudentsPanel";

import ReportsPanel from "@/components/ReportsPanel";
import ReportsAnalyticsPanel from "@/components/ReportsAnalyticsPanel";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";
import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";

export default function PrincipalDashboard() {
  const router = useRouter();

  const [profile, setProfile] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [staffPage, setStaffPage] = useState(1);

  // Only these six years will appear in the dropdown.
  const years = ["1", "2", "3", "4", "5", "6"];

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/");
        return;
      }

      try {
        const token = await user.getIdTokenResult(true);

        if (token.claims.role !== "principal") {
          router.replace("/");
          return;
        }

        const response = await fetch("/api/principal/data", {
          headers: {
            Authorization: `Bearer ${await user.getIdToken()}`,
          },
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load Principal dashboard."
          );
        }

        setProfile(data.profile);
        setStudents(data.students || []);
        setStaff(data.staff || []);
      } catch (e: any) {
        setError(e.message || "Unable to load dashboard.");
      }
    });

    return () => unsubscribe();
  }, [router]);

  // Normalize year values from Firebase.
  // Examples: "1st Year" -> "1", "2nd Year" -> "2".
  function normalizeYear(value: any) {
    const text = String(value || "").trim().toLowerCase();

    const match = text.match(/^\s*(\d+)/);

    return match ? match[1] : "";
  }

  // Filter students by selected year and search.
  const filtered = students.filter((s) => {
    const studentYear = normalizeYear(s.year);

    const matchesYear =
      year === "all" || studentYear === year;

    const searchText = search.trim().toLowerCase();

    const matchesSearch =
      !searchText ||
      [
        s.rollNo,
        s.name,
        s.email,
        s.course,
        s.branch,
        s.year,
        s.section,
      ].some((value) =>
        String(value || "").toLowerCase().includes(searchText)
      );

    return matchesYear && matchesSearch;
  });

  const paginatedStaff = staff.slice((staffPage - 1) * TABLE_PAGE_SIZE, staffPage * TABLE_PAGE_SIZE);

  useEffect(() => {
    setStaffPage(1);
  }, [year, search]);

  async function logout() {
    await signOut(auth);
    router.replace("/");
  }

  return (
    <main className="shell">


      <header className="top">
        <div>
          <div className="brand">TalentFarm / Principal</div>
          <p className="muted">College academic overview</p>
        </div>

        <button className="btn secondary" onClick={logout}>
          Logout
        </button>
      </header>

      {profile ? (
        <>
          {/* Welcome section */}
          <section className="card welcomeCard">
            <div>
              <span className="eyebrow">PRINCIPAL WORKSPACE</span>
              <h1>Welcome, {profile.name}</h1>
              <p className="muted">
                {profile.college} · {profile.email}
              </p>
            </div>

            <span className="rolePill">Principal</span>
          </section>

          {/* Dashboard statistics */}
          <div className="grid">
            <div className="card">
              <div className="muted">Students</div>
              <div className="stat">{students.length}</div>
            </div>

            <div className="card">
              <div className="muted">Total HODs</div>
              <div className="stat">
                {staff.filter((x) => x.role === "hod").length}
              </div>
            </div>

            <div className="card">
              <div className="muted">Faculty Coordinators</div>
              <div className="stat">
                {
                  staff.filter(
                    (x) => x.role === "faculty_coordinator"
                  ).length
                }
              </div>
            </div>
          </div>

          {/* College staff */}
          <section className="card">
            <h2>College staff</h2>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Course</th>
                    <th>Branch</th>
                  </tr>
                </thead>

                <tbody>
                  {paginatedStaff.map((u, i) => (
                    <tr key={u.uid || i}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td>{u.role}</td>
                      <td>{u.course || "—"}</td>
                      <td>
                        {u.branch ||
                          u.assignments
                            ?.map((a: any) => a.branch)
                            .join(", ") ||
                          "—"}
                      </td>
                    </tr>
                  ))}

                  {!staff.length && (
                    <tr>
                      <td colSpan={5}>No staff records found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination page={staffPage} totalItems={staff.length} onPageChange={setStaffPage} />
          </section>

        </>
      ) : (
        <section className="card">
          {error || "Loading Principal dashboard..."}
        </section>
      )}

      {error && <p className="error">{error}</p>}
          <ReportsAnalyticsPanel />
      <UniqueStudentsPanel />
      <ReportsPanel />
    </main>
  );
}
