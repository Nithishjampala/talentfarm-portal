
"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  updateProfile,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { academicOptions, unique } from "@/lib/options";

type Assignment = {
  branch: string;
  years: string[];
  semester: string;
  sections: string[];
};

type SavedAssignment = {
  branch: string;
  year: string;
  semester: string;
  sections: string[];
};

const blankAssignment = (): Assignment => ({
  branch: "",
  years: [],
  semester: "",
  sections: [],
});

export default function RegisterPage() {
  const router = useRouter();

  const [role, setRole] = useState("hod");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [college, setCollege] = useState("");
  const [course, setCourse] = useState("");
  const [branch, setBranch] = useState("");
  const [assignments, setAssignments] = useState<Assignment[]>([
    blankAssignment(),
  ]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const colleges = useMemo(
    () => unique(academicOptions.map((x) => x.college)),
    []
  );

  const courses = useMemo(
    () =>
      unique(
        academicOptions
          .filter((x) => x.college === college)
          .map((x) => x.course)
      ),
    [college]
  );

  const branches = useMemo(
    () =>
      unique(
        academicOptions
          .filter(
            (x) => x.college === college && x.course === course
          )
          .map((x) => x.branch)
      ),
    [college, course]
  );

  const optionsFor = (a: Assignment) =>
    academicOptions.filter(
      (x) =>
        x.college === college &&
        x.course === course &&
        x.branch === (a.branch || "General")
    );

  const yearsFor = (a: Assignment) =>
    unique(optionsFor(a).map((x) => x.year));

  // Only show semesters available for every selected year.
  const semestersFor = (a: Assignment) => {
    if (!a.years.length) return [];

    const available = unique(
      optionsFor(a).map((x) => x.semester)
    );

    return available.filter((semester) =>
      a.years.every((year) =>
        optionsFor(a).some(
          (x) => x.year === year && x.semester === semester
        )
      )
    );
  };

  // Sections available across the selected years and semester.
  const sectionsFor = (a: Assignment) => {
    if (!a.years.length) return [];

    return unique(
      optionsFor(a)
        .filter(
          (x) =>
            a.years.includes(x.year) &&
            (!a.semester || x.semester === a.semester)
        )
        .map((x) => x.section)
    );
  };

  const patchAssignment = (
    i: number,
    patch: Partial<Assignment>
  ) => {
    setAssignments((old) =>
      old.map((a, n) =>
        n === i ? { ...a, ...patch } : a
      )
    );
  };

  function toggleYear(i: number, selectedYear: string) {
    const assignment = assignments[i];

    const nextYears = assignment.years.includes(selectedYear)
      ? assignment.years.filter((y) => y !== selectedYear)
      : [...assignment.years, selectedYear];

    patchAssignment(i, {
      years: nextYears,
      semester: "",
      sections: [],
    });
  }

  function toggleSection(i: number, selectedSection: string) {
    const assignment = assignments[i];

    const nextSections = assignment.sections.includes(selectedSection)
      ? assignment.sections.filter((s) => s !== selectedSection)
      : [...assignment.sections, selectedSection];

    patchAssignment(i, { sections: nextSections });
  }

  // Expand multiple selected years into individual records.
  // This preserves compatibility with the existing registration API.
  function buildSavedAssignments(): SavedAssignment[] {
    const saved: SavedAssignment[] = [];

    for (const assignment of assignments) {
      for (const selectedYear of assignment.years) {
        const availableSections = unique(
          optionsFor(assignment)
            .filter(
              (x) =>
                x.year === selectedYear &&
                (!assignment.semester ||
                  x.semester === assignment.semester)
            )
            .map((x) => x.section)
        );

        const selectedSections = assignment.sections.filter((s) =>
          availableSections.includes(s)
        );

        saved.push({
          branch: assignment.branch,
          year: selectedYear,
          semester: assignment.semester,
          sections: selectedSections,
        });
      }
    }

    return saved;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    setBusy(true);
    setMessage("");

    let newUser: typeof auth.currentUser = null;

    try {
      if (!name.trim()) {
        throw new Error("Enter your full name.");
      }

      if (password.length < 8) {
        throw new Error(
          "Password must contain at least 8 characters."
        );
      }

      if (role !== "other" && !college) {
        throw new Error("Select your college.");
      }

      if (
        (role === "hod" || role === "faculty_coordinator") &&
        !course
      ) {
        throw new Error("Select your course.");
      }

      if (role === "hod" && branches.length && !branch) {
        throw new Error("Select your branch.");
      }

      let savedAssignments: SavedAssignment[] = [];

      if (role === "faculty_coordinator") {
        if (
          !assignments.length ||
          assignments.some(
            (a) =>
              !a.years.length ||
              (branches.length > 0 && !a.branch)
          )
        ) {
          throw new Error(
            "Select a branch and at least one year for every assignment."
          );
        }

        if (
          assignments.some(
            (a) =>
              sectionsFor(a).length > 0 &&
              a.sections.length === 0
          )
        ) {
          throw new Error(
            "Select at least one section for each assignment."
          );
        }

        if (
          assignments.some(
            (a) =>
              a.sections.some(
                (section) => !sectionsFor(a).includes(section)
              )
          )
        ) {
          throw new Error(
            "One or more selected sections are no longer available."
          );
        }

        savedAssignments = buildSavedAssignments();

        if (!savedAssignments.length) {
          throw new Error("No valid coordinator assignments found.");
        }
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        email.trim().toLowerCase(),
        password
      );

      newUser = credential.user;

      await updateProfile(credential.user, {
        displayName: name.trim(),
      });

      const idToken = await credential.user.getIdToken(true);

      const response = await fetch("/api/hod/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          role,
          name: name.trim(),
          college,
          course,
          branch,
          assignments:
            role === "faculty_coordinator"
              ? savedAssignments
              : assignments,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Registration could not be completed."
        );
      }

      await credential.user.getIdToken(true);

      const destination =
        role === "principal"
          ? "/principal"
          : role === "faculty_coordinator"
            ? "/faculty-coordinator"
            : role === "other"
              ? "/other"
              : "/hod";

      router.replace(destination);
    } catch (err: any) {
      if (newUser) {
        try {
          await deleteUser(newUser);
        } catch {
          // Keep the original error visible.
        }
      }

      setMessage(
        err?.message || "Could not complete registration."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell registerShell">
      <section className="card registerCard">
        <div className="brand">TalentFarm</div>

        <p className="muted">
          Faculty & academic staff registration
        </p>

        <h1>Create your account</h1>

        <p className="muted">
          Select your role and enter your approved academic details.
        </p>

        <form onSubmit={submit}>
          <label>Registration role</label>

          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setMessage("");
              setCollege("");
              setCourse("");
              setBranch("");
              setAssignments([blankAssignment()]);
            }}
          >
            <option value="hod">HOD</option>
            <option value="faculty_coordinator">
              Faculty Coordinator
            </option>
            <option value="principal">Principal</option>
            <option value="other">Other</option>
          </select>

          <div className="formGrid">
            <label>
              Full name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter full name"
              />
            </label>

            <label>
              Email ID
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@college.edu"
              />
            </label>
          </div>

          <label>
            Password
            <input
              required
              minLength={8}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>

          {role !== "other" && (
            <>
              <label>College</label>

              <select
                required
                value={college}
                onChange={(e) => {
                  setCollege(e.target.value);
                  setCourse("");
                  setBranch("");
                  setAssignments([blankAssignment()]);
                }}
              >
                <option value="">Select college</option>
                {colleges.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </>
          )}

          {(role === "hod" ||
            role === "faculty_coordinator") && (
            <>
              <div className="formGrid">
                <label>
                  Course
                  <select
                    required
                    value={course}
                    disabled={!college}
                    onChange={(e) => {
                      setCourse(e.target.value);
                      setBranch("");
                      setAssignments([blankAssignment()]);
                    }}
                  >
                    <option value="">Select course</option>
                    {courses.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>

                {role === "hod" && (
                  <label>
                    Branch
                    <select
                      required={branches.length > 0}
                      disabled={!course || !branches.length}
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                    >
                      <option value="">
                        {branches.length
                          ? "Select branch"
                          : "Automatic"}
                      </option>
                      {branches.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {role === "hod" && (
                <p className="small">
                  HOD access covers all academic combinations under
                  the selected branch.
                </p>
              )}
            </>
          )}

          {role === "faculty_coordinator" && (
            <>
              <div className="sectionHeading">
                <div>
                  <h2>Coordinator assignments</h2>
                  <p className="muted">
                    Select multiple years and sections for each branch.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn secondary"
                  onClick={() =>
                    setAssignments((a) => [
                      ...a,
                      blankAssignment(),
                    ])
                  }
                >
                  + Add assignment
                </button>
              </div>

              {assignments.map((a, i) => {
                const yrs = yearsFor(a);
                const sems = semestersFor(a);
                const secs = sectionsFor(a);

                return (
                  <div className="assignment" key={i}>
                    <div className="assignmentTop">
                      <strong>Assignment {i + 1}</strong>

                      {assignments.length > 1 && (
                        <button
                          type="button"
                          className="textButton"
                          onClick={() =>
                            setAssignments((old) =>
                              old.filter((_, n) => n !== i)
                            )
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <label>
                      Branch
                      <select
                        required={branches.length > 0}
                        value={a.branch}
                        onChange={(e) =>
                          patchAssignment(i, {
                            branch: e.target.value,
                            years: [],
                            semester: "",
                            sections: [],
                          })
                        }
                      >
                        <option value="">Select branch</option>
                        {branches.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>

                    <label>Select Years (multiple)</label>

                    {yrs.length > 0 ? (
                      <div className="checks">
                        {yrs.map((y) => (
                          <label className="check" key={y}>
                            <input
                              type="checkbox"
                              checked={a.years.includes(y)}
                              onChange={() => toggleYear(i, y)}
                            />
                            <span>{y}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className="small muted">
                        Select a branch to see available years.
                      </p>
                    )}

                    <label>Semester (single selection)</label>

                    <select
                      disabled={!a.years.length || !sems.length}
                      value={a.semester}
                      onChange={(e) =>
                        patchAssignment(i, {
                          semester: e.target.value,
                          sections: [],
                        })
                      }
                    >
                      <option value="">
                        All / Select semester
                      </option>
                      {sems.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>

                    {a.years.length > 0 && (
                      <>
                        <label>Sections (multiple)</label>

                        {secs.length > 0 ? (
                          <div className="checks">
                            {secs.map((s) => (
                              <label
                                className="check"
                                key={s}
                              >
                                <input
                                  type="checkbox"
                                  checked={a.sections.includes(s)}
                                  onChange={() =>
                                    toggleSection(i, s)
                                  }
                                />
                                <span>{s}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="small muted">
                            No section options found for this selection.
                          </p>
                        )}
                      </>
                    )}

                    {a.years.length > 0 && (
                      <p className="small">
                        Selected years: {a.years.join(", ")}
                        {" · "}
                        Sections:{" "}
                        {a.sections.length
                          ? a.sections.join(", ")
                          : "None selected"}
                      </p>
                    )}
                  </div>
                );
              })}
            </>
          )}

          <button
            className="btn submitBtn"
            type="submit"
            disabled={busy}
          >
            {busy ? "Registering..." : "Create account"}
          </button>
        </form>

        {message && <p className="error">{message}</p>}

        <p className="small centerText">
          Already registered? <a href="/">Login here</a>
        </p>
      </section>
    </main>
  );
}
