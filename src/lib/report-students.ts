export type DirectoryStudent = {
  key: string;
  name: string;
  email: string;
  rollNo: string;
  college: string;
  course: string;
  branch: string;
  year: string;
  semester: string;
  section: string;
  reports: string[];
};

function norm(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function field(row: Record<string, any>, aliases: string[]): string {
  const wanted = aliases.map((x) => x.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const key = Object.keys(row).find((k) =>
    wanted.includes(k.toLowerCase().replace(/[^a-z0-9]/g, ""))
  );
  return key ? String(row[key] ?? "").trim() : "";
}

function identity(row: Record<string, any>): string {
  const email = field(row, ["Email", "Learner Email"]).toLowerCase();
  const roll = field(row, ["Roll No.", "Roll No", "Roll Number"]).toLowerCase();
  return email || (roll ? `roll:${roll}` : "");
}

const REPORT_LABELS: Record<string, string> = {
  attendance: "Attendance",
  quiz: "Quiz Details",
  problem_submissions: "Problem Statement Submissions",
  live_feedback: "Live Session Feedback",
};

export function buildReportStudentDirectory(
  reportsTree: Record<string, any>,
  directory: Record<string, any> = {}
): DirectoryStudent[] {
  const merged = new Map<string, DirectoryStudent>();

  for (const [reportType, records] of Object.entries(reportsTree || {})) {
    const label = REPORT_LABELS[reportType];
    if (!label || !records || typeof records !== "object") continue;

    for (const raw of Object.values(records) as any[]) {
      if (!raw || typeof raw !== "object") continue;
      const row = raw as Record<string, any>;
      const student = {
        name: field(row, ["Student", "Participant", "Name"]),
        email: field(row, ["Email", "Learner Email"]),
        rollNo: field(row, ["Roll No.", "Roll No", "Roll Number"]),
        college: field(row, ["College", "College Name"]),
        course: field(row, ["Course"]),
        branch: field(row, ["Branch"]),
        year: field(row, ["Year"]),
        semester: field(row, ["Semester"]),
        section: field(row, ["Section"]),
      };
      const key = identity(row);
      if (!key) continue;

      const existing = merged.get(key) || {
        key, name: "", email: "", rollNo: "", college: "", course: "",
        branch: "", year: "", semester: "", section: "", reports: [],
      };

      for (const k of ["name", "email", "rollNo", "college", "course", "branch", "year", "semester", "section"] as const) {
        if (!existing[k] && student[k]) existing[k] = student[k];
      }
      if (!existing.reports.includes(label)) existing.reports.push(label);
      merged.set(key, existing);
    }
  }

  // Admin-maintained overrides enrich or add a directory entry without
  // modifying the source Excel reports.
  for (const value of Object.values(directory.overrides || {}) as any[]) {
    if (!value || typeof value !== "object") continue;
    const email = norm(value.email);
    const roll = norm(value.rollNo);
    const key = email || (roll ? `roll:${roll}` : "");
    if (!key) continue;
    const existing = merged.get(key) || {
      key, name: "", email: "", rollNo: "", college: "", course: "",
      branch: "", year: "", semester: "", section: "", reports: ["Manually Added"],
    };
    for (const k of ["name", "email", "rollNo", "college", "course", "branch", "year", "semester", "section"] as const) {
      if (value[k] !== undefined && String(value[k]).trim()) existing[k] = String(value[k]).trim();
    }
    if (!existing.reports.length) existing.reports = ["Manually Added"];
    merged.set(key, existing);
  }

  const hidden = new Set(
    Object.values(directory.hidden || {})
      .filter((x): x is string => typeof x === "string")
      .map(norm)
  );

  return [...merged.values()]
    .filter((student) => !hidden.has(norm(student.key)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
