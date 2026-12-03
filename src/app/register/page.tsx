
"use client";

import { useMemo, useState } from "react";
import {
  createUserWithEmailAndPassword,
  updateProfile,
  deleteUser,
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

export default function RegisterFaculty() {
  const router = useRouter();

  const [role, setRole] = useState("hod");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [college, setCollege] = useState("");
  const [course, setCourse] = useState("");
  const [branch, setBranch] = useState("");

  // Only one assignment is allowed
  const [assignments, setAssignments] = useState<Assignment[]>([
    { branch: "", year: "", semester: "", sections: [] },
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

  const assignment = assignments[0];

  const updateAssignment = (patch: Partial<Assignment>) => {
    setAssignments((old) =>
      old.map((a, index) =>
        index === 0 ? { ...a, ...patch } : a
      )
    );
  };

  const optionsFor = (a: Assignment) =>
    academicOptions.filter(
      (x) =>
        x.college === college &&
        x.course === course &&
        x.branch === a.branch
    );

  const yearsFor = (a: Assignment) =>
    unique(optionsFor(a).map((x) => x.year));

  const semestersFor = (a: Assignment) =>
    unique(
      optionsFor(a)
        .filter((x) => !a.year || x.year === a.year)
        .map((x) => x.semester)
    );

  const sectionsFor = (a: Assignment) =>
    unique(
      optionsFor(a)
        .filter(
          (x) =>
            (!a.year || x.year === a.year) &&
            (!a.semester || x.semester === a.semester)
        )
        .map((x) => x.section)
    );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");

    let createdUser: any = null;

    try {
      if (role !== "other" && (!college || !course)) {
        throw new Error("Select college and course.");
      }

      if (role === "hod" && !branch) {
        throw new Error("Select branch.");
      }

      if (
        role === "faculty_coordinator" &&
        (!assignment.branch || !assignment.year)
      ) {
        throw new Error("Select branch and year.");
      }

      if (
        role === "faculty_coordinator" &&
        sectionsFor(assignment).length > 0 &&
        assignment.sections.length === 0
      ) {
        throw new Error("Select at least one section.");
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        email.trim().toLowerCase(),
        password
      );

      createdUser = credential.user;

      await updateProfile(credential.user, {
        displayName: name.trim(),
      });

      const token = await credential.user.getIdToken(true);

      const res = await fetch("/api/hod/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          role,
          name,
          college,
          course,
          branch,
          assignments:
            role === "faculty_coordinator"
              ? [assignment]
              : [],
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Registration failed.");
      }

      await credential.user.getIdToken(true);

      router.replace(role === "other" ? "/other" : "/hod");
    } catch (err: any) {
      if (createdUser) {
        try {
          await deleteUser(createdUser);
        } catch {}
      }

      setMessage(
        err.message || "Could not complete registration."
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
          Choose your role. Academic options are loaded from the
          approved college options list.
        </p>

        <form onSubmit={submit}>
          <label>Registration role</label>

          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setMessage("");
            }}
          >
            <option value="hod">HOD</option>
            <option value="faculty_coordinator">
              Faculty Coordinator
            </option>
            <option value="other">Other</option>
          </select>

          <div className="formGrid">
            <div>
              <label>Full name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter full name"
              />
            </div>

            <div>
              <label>Email ID</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@college.edu"
              />
            </div>
          </div>

          <label>Password</label>

          <input
            required
            minLength={8}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />

          {role !== "other" && (
            <>
              <div className="formGrid">
                <div>
                  <label>College</label>

                  <select
                    required
                    value={college}
                    onChange={(e) => {
                      setCollege(e.target.value);
                      setCourse("");
                      setBranch("");
                      setAssignments([
                        {
                          branch: "",
                          year: "",
                          semester: "",
                          sections: [],
                        },
                      ]);
                    }}
                  >
                    <option value="">Select college</option>

                    {colleges.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label>Course</label>

                  <select
                    required
                    disabled={!college}
                    value={course}
                    onChange={(e) => {
                      setCourse(e.target.value);
                      setBranch("");
                      setAssignments([
                        {
                          branch: "",
                          year: "",
                          semester: "",
                          sections: [],
                        },
                      ]);
                    }}
                  >
                    <option value="">Select course</option>

                    {courses.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {role === "hod" && (
                <>
                  <label>Branch</label>

                  <select
                    required
                    disabled={!course}
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    <option value="">Select branch</option>

                    {branches.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>

                  <p className="small">
                    HOD access covers the selected branch across
                    the academic combinations listed in the
                    options file.
                  </p>
                </>
              )}

              {role === "faculty_coordinator" && (
                <>
                  <div className="sectionHeading">
                    <div>
                      <h2>Coordinator assignment</h2>
                      <p className="muted">
                        Select one branch, year, semester and
                        sections as applicable.
                      </p>
                    </div>
                  </div>

                  <div className="assignment">
                    <div className="formGrid three">
                      <div>
                        <label>Branch</label>

                        <select
                          required
                          value={assignment.branch}
                          onChange={(e) => {
                            const b = e.target.value;

                            const ys = unique(
                              academicOptions
                                .filter(
                                  (x) =>
                                    x.college === college &&
                                    x.course === course &&
                                    x.branch === b
                                )
                                .map((x) => x.year)
                            );

                            const y =
                              ys.length === 1 ? ys[0] : "";

                            const ss = unique(
                              academicOptions
                                .filter(
                                  (x) =>
                                    x.college === college &&
                                    x.course === course &&
                                    x.branch === b &&
                                    (!y || x.year === y)
                                )
                                .map((x) => x.semester)
                            );

                            updateAssignment({
                              branch: b,
                              year: y,
                              semester:
                                ss.length === 1 ? ss[0] : "",
                              sections: [],
                            });
                          }}
                        >
                          <option value="">Select branch</option>

                          {branches.map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label>Year</label>

                        <select
                          required
                          disabled={!course || !assignment.branch}
                          value={assignment.year}
                          onChange={(e) => {
                            const y = e.target.value;

                            const ss = unique(
                              optionsFor(assignment)
                                .filter((x) => x.year === y)
                                .map((x) => x.semester)
                            );

                            updateAssignment({
                              year: y,
                              semester:
                                ss.length === 1 ? ss[0] : "",
                              sections: [],
                            });
                          }}
                        >
                          <option value="">Select year</option>

                          {yearsFor(assignment).map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label>Semester</label>

                        <select
                          required={semestersFor(assignment).length > 0}
                          disabled={
                            !assignment.year ||
                            !semestersFor(assignment).length
                          }
                          value={assignment.semester}
                          onChange={(e) =>
                            updateAssignment({
                              semester: e.target.value,
                              sections: [],
                            })
                          }
                        >
                          <option value="">
                            {semestersFor(assignment).length
                              ? "Select semester"
                              : "Not applicable"}
                          </option>

                          {semestersFor(assignment).map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {sectionsFor(assignment).length > 0 ? (
                      <>
                        <label className="sectionLabel">
                          Sections (select multiple if required)
                        </label>

                        <div className="checks">
                          {sectionsFor(assignment).map((s) => (
                            <label className="check" key={s}>
                              <input
                                type="checkbox"
                                checked={assignment.sections.includes(s)}
                                onChange={(e) =>
                                  updateAssignment({
                                    sections: e.target.checked
                                      ? [...assignment.sections, s]
                                      : assignment.sections.filter(
                                          (x) => x !== s
                                        ),
                                  })
                                }
                              />

                              <span>{s}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    ) : (
                      assignment.year && (
                        <p className="autoNote">
                          No section options are listed for this
                          combination. This assignment will be
                          selected automatically.
                        </p>
                      )
                    )}
                  </div>
                </>
              )}
            </>
          )}

          <button className="btn submitBtn" disabled={busy}>
            {busy ? "Registering..." : "Create account"}
          </button>
        </form>

        {message && <p className="error">{message}</p>}

        <p className="small">
          Already registered? <a href="/">Login here</a>
        </p>
      </section>
    </main>
  );
}
