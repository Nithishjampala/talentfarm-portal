
export const REPORT_CONFIG = {
  attendance: {
    label: "Attendance",
    headers: [
      "Student", "Email", "Roll No.", "ID", "College",
      "Course", "Branch", "Section", "Year", "Semester",
      "PS ID", "PS Name", "Team", "Total Sessions",
      "Sessions Attended", "Att % by Sessions",
      "Session Hours", "Attended Hours", "Att% by Hours",
    ],
    required: ["Student", "Roll No.", "College"],
  },

  quiz: {
    label: "Quiz Details",
    headers: [
      "Cohort", "Learner Email", "Roll No.", "College",
      "Course", "Branch", "Semester", "Quiz", "Status",
      "No. of Attempts", "Score",
    ],
    required: ["Learner Email", "Roll No.", "College", "Quiz"],
  },

  problem_submissions: {
    label: "Problem Statement Submissions",
    headers: [
      "Participant", "ID", "Email", "Mobile", "College Name",
      "Year", "PS Name", "Team", "Assignment Name", "PS ID",
      "Deadline Date", "End Date", "Latest Submission Date",
      "Submission Status", "Attempt", "Assignment Status",
      "Average Rating",
    ],
    required: ["Participant", "Email", "College Name", "PS ID"],
  },

  live_feedback: {
    label: "Live Session Feedback",
    headers: [
      "Student", "ID", "Email", "Mobile", "College",
      "Course", "Branch", "Year", "Semester", "Team Name",
      "PS Name", "Live Session", "Feedback Category",
      "feedback_question", "feedback_response", "Rating",
    ],
    required: ["Student", "Email", "College"],
  },
} as const;

export type ReportType = keyof typeof REPORT_CONFIG;

export function normalizeReportHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function validateReportHeaders(
  type: string,
  headers: unknown[]
): string | null {
  if (!Object.prototype.hasOwnProperty.call(REPORT_CONFIG, type)) {
    return "Select a valid report type.";
  }

  const config = REPORT_CONFIG[type as ReportType];

  const actual = headers.map(normalizeReportHeader);
  const expected = config.headers.map(normalizeReportHeader);

  if (
    actual.length !== expected.length ||
    actual.some((header, index) => header !== expected[index])
  ) {
    return `Wrong Excel format for ${config.label}. Expected columns in this exact order: ${config.headers.join(", ")}`;
  }

  return null;
}
