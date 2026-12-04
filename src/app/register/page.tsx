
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
  year: string;
  semester: string;
  sections: string[];
};

const blankAssignment = (): Assignment => ({
  branch: "",
  year: "",
  semester: "",
  sections: [],
});

const sortValues = (values: string[]) =>
  [...new Set(values.map((v) => String(v ?? "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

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
    () => sortValues(academicOptions.map((x) => x.college)),
    []
  );

  const courses = useMemo(
    () =>
      sortValues(
        academicOptions
          .filter((x) => x.college === college)
          .map((x) => x.course)
      ),
    [college]
  );

  const branches = useMemo(
    () =>
      sortValues(
        academicOptions
          .filter(
            (x) => x.college === college && x.course === course
          )
          .map((x) => x.branch)
      ),
    [college, course]
  );

  // Academic records for one selected assignment.
  // Blank branch values are supported; no fake "General" branch is added.
  const optionsFor = (a: Assignment) =>
    academicOptions.filter(
      (x) =>
        x.college === college &&
        x.course === course &&
        String(x.branch ?? "").trim() === a.branch
    );

  const yearsFor = (a: Assignment) =>
    sortValues(optionsFor(a).map((x) => x.year));

  const semestersFor = (a: Assignment) => {
    if (!a.year) return [];

    return sortValues(
      optionsFor(a)
        .filter((x) => String(x.year) === a.year)
        .map((x) => x.semester)
    );
  };

  // Sections are derived from the exact college, course, branch,
  // year and semester combination selected by the coordinator.
  const sectionsFor = (a: Assignment) => {
    if (!a.year || !a.semester) return [];

    return sortValues(
      optionsFor(a)
        .filter(
          (x) =>
            String(x.year) === a.year &&
            String(x.semester) === a.semester &&
            String(x.section ?? "").trim() !== ""
        )
        .map((x) => String(x.section).trim())
    );
  };

  const patchAssignment = (
    index: number,
    patch: Partial<Assignment>
  ) => {
    setAssignments((old) =>
      old.map((item, i) =>
        i === index ? { ...item, ...patch } : item
      )
    );
  };

  function toggleSection(
    index: number,
    sectionName: string,
    checked: boolean
  ) {
    const current = assignments[index].sections;

    patchAssignment(index, {
      sections: checked
        ? [...new Set([...current, sectionName])]
        : current.filter((item) => item !== sectionName),
    });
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

      if (!email.trim()) {
        throw new Error("Enter your email address.");
      }

      if (password.length < 8) {
        throw new Error("Password must contain at least 8 characters.");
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

      if (role === "hod" && branches.length > 0 && !branch) {
        throw new Error("Select your branch.");
      }

      if (role === "faculty_coordinator") {
        if (!assignments.length) {
          throw new Error("Add at least one assignment.");
        }

        for (let i = 0; i < assignments.length; i++) {
          const a = assignments[i];

          if (branches.length > 0 && !a.branch) {
            throw new Error(`Select a branch in Assignment ${i + 1}.`);
          }

          if (!a.year) {
            throw new Error(`Select a year in Assignment ${i + 1}.`);
          }

          if (!a.semester) {
            throw new Error(`Select a semester in Assignment ${i + 1}.`);
          }

          const availableSections = sectionsFor(a);

          if (
            availableSections.length > 0 &&
            a.sections.length === 0
          ) {
            throw new Error(
              `Select at least one section in Assignment ${i + 1}.`
            );
          }

          if (
            a.sections.some(
              (sectionName) =>
                !availableSections.includes(sectionName)
            )
          ) {
            throw new Error(
              `Invalid section selected in Assignment ${i + 1}. Please select again.`
            );
          }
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

      const savedAssignments =
        role === "faculty_coordinator"
          ? assignments.map((a) => ({
              branch: a.branch,
              year: a.year,
              semester: a.semester,
              sections: a.sections,
            }))
          : [];

      const response = await fetch("/api/hod/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          role,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          college,
          course,
          branch,
          assignments: savedAssignments,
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
          // Keep the original registration error visible.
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
          Select your role and enter your academic details.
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
                {colleges.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </>
          )}

          {(role === "hod" ||
            role === "faculty_coordinator") && (
            <div className="formGrid">
              <label>
                Course
                <select
                  required
                  disabled={!college}
                  value={course}
                  onChange={(e) => {
                    setCourse(e.target.value);
                    setBranch("");
                    setAssignments([blankAssignment()]);
                  }}
                >
                  <option value="">Select course</option>
                  {courses.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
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
                        : "No branch selection"}
                    </option>
                    {branches.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {role === "hod" && (
            <p className="small">
              HOD access covers academic records under the selected
              college, course and branch.
            </p>
          )}

          {role === "faculty_coordinator" && (
            <>
              <div className="sectionHeading">
                <div>
                  <h2>Coordinator assignments</h2>
                  <p className="muted">
                    Select a branch, year, semester and one or more
                    available sections.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn secondary"
                  onClick={() =>
                    setAssignments((old) => [
                      ...old,
                      blankAssignment(),
                    ])
                  }
                >
                  + Add assignment
                </button>
              </div>

              {assignments.map((a, index) => {
                const years = yearsFor(a);
                const semesters = semestersFor(a);
                const sections = sectionsFor(a);

                return (
                  <div className="assignment" key={index}>
                    <div className="assignmentTop">
                      <strong>Assignment {index + 1}</strong>

                      {assignments.length > 1 && (
                        <button
                          type="button"
                          className="textButton"
                          onClick={() =>
                            setAssignments((old) =>
                              old.filter((_, i) => i !== index)
                            )
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="formGrid three">
                      <label>
                        Branch
                        <select
                          required={branches.length > 0}
                          value={a.branch}
                          disabled={!course}
                          onChange={(e) =>
                            patchAssignment(index, {
                              branch: e.target.value,
                              year: "",
                              semester: "",
                              sections: [],
                            })
                          }
                        >
                          <option value="">
                            {branches.length
                              ? "Select branch"
                              : "No branch"}
                          </option>

                          {branches.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Year
                        <select
                          required
                          disabled={!course || (branches.length > 0 && !a.branch)}
                          value={a.year}
                          onChange={(e) =>
                            patchAssignment(index, {
                              year: e.target.value,
                              semester: "",
                              sections: [],
                            })
                          }
                        >
                          <option value="">Select year</option>
                          {years.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Semester
                        <select
                          required
                          disabled={!a.year || !semesters.length}
                          value={a.semester}
                          onChange={(e) =>
                            patchAssignment(index, {
                              semester: e.target.value,
                              sections: [],
                            })
                          }
                        >
                          <option value="">Select semester</option>
                          {semesters.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {a.year && a.semester && (
                      <div className="sectionOptions">
                        <label>Available sections</label>

                        {sections.length > 0 ? (
                          <div className="checks">
                            {sections.map((sectionName) => (
                              <label
                                className="check"
                                key={sectionName}
                              >
                                <input
                                  type="checkbox"
                                  checked={a.sections.includes(
                                    sectionName
                                  )}
                                  onChange={(e) =>
                                    toggleSection(
                                      index,
                                      sectionName,
                                      e.target.checked
                                    )
                                  }
                                />
                                <span>{sectionName}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="small muted">
                            No sections are configured for this
                            college, course, branch, year and semester.
                            This assignment will cover records for
                            this combination without a section
                            restriction.
                          </p>
                        )}
                      </div>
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
