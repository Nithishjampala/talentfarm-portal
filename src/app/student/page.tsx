
"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";

const labels: any = {
  attendance: "Attendance by Session",
  quiz: "Quiz Details",
  live_feedback: "Session Feedback",
  problem_submissions: "Problem Statements",
};

// Table Component
function Table({ rows }: any) {
  if (!rows?.length) {
    return <p className="muted">No records found.</p>;
  }

  const keys = Object.keys(rows[0]).filter((k) => k !== "id");

  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((r: any, i: number) => (
            <tr key={r.id || i}>
              {keys.map((k) => (
                <td key={k}>{String(r[k] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Count Bar Chart
function CountBarChart({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...items.map((x) => x.value));

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{title}</h2>

      {items.length ? (
        <div style={{ display: "grid", gap: 12 }}>
          {items.map((item) => (
            <div
              key={item.label}
              style={{
                display: "grid",
                gridTemplateColumns:
                  "minmax(110px, 1fr) minmax(100px, 3fr) 38px",
                gap: 10,
                alignItems: "center",
              }}
            >
              <span style={{ fontSize: 14 }}>{item.label}</span>

              <div
                style={{
                  height: 12,
                  background: "var(--muted-bg, #edf1f7)",
                  borderRadius: 20,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.max(0, (item.value / max) * 100)}%`,
                    background: "#3978d5",
                    borderRadius: 20,
                  }}
                />
              </div>

              <strong style={{ textAlign: "right" }}>
                {item.value}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No records found.</p>
      )}
    </section>
  );
}

// Count Pie Chart
function CountPieChart({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: number }[];
}) {
  const total = items.reduce((n, x) => n + x.value, 0);

  const colors = [
    "#3978d5",
    "#16a085",
    "#e0a126",
    "#bd5b9b",
    "#8b6bd6",
    "#d66b48",
  ];

  let cursor = 0;

  const stops = items.map((x, i) => {
    const start = cursor;
    cursor += total ? (x.value / total) * 100 : 0;

    return `${colors[i % colors.length]} ${start}% ${cursor}%`;
  });

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2>{title}</h2>

      {total > 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 24,
            alignItems: "center",
          }}
        >
          <div
            role="img"
            aria-label={`${title}: ${items
              .map((x) => `${x.label} ${x.value}`)
              .join(", ")}`}
            style={{
              width: 170,
              height: 170,
              borderRadius: "50%",
              background: `conic-gradient(${stops.join(",")})`,
              flexShrink: 0,
            }}
          />

          <div style={{ display: "grid", gap: 10 }}>
            {items.map((x, i) => (
              <div
                key={x.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 3,
                    background: colors[i % colors.length],
                  }}
                />

                <span>{x.label}</span>
                <strong>{x.value}</strong>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="muted">No records found.</p>
      )}
    </section>
  );
}

// Count Records by Field
function countBy(
  rows: any[],
  aliases: string[],
  fallback = "Other"
) {
  const counts = new Map<string, number>();

  const wanted = aliases.map((k) =>
    k.toLowerCase().replace(/[^a-z0-9]/g, "")
  );

  rows.forEach((row) => {
    const matchedKey = Object.keys(row || {}).find((k) =>
      wanted.includes(k.toLowerCase().replace(/[^a-z0-9]/g, ""))
    );

    const raw = matchedKey ? row[matchedKey] : fallback;
    const key = String(raw ?? fallback).trim() || fallback;

    counts.set(key, (counts.get(key) || 0) + 1);
  });

  return Array.from(counts, ([label, value]) => ({
    label,
    value,
  }));
}

// Main Student Details Content
function StudentDetailsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const key = params.get("key") || "";

  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/");
        return;
      }

      try {
        setLoading(true);
        setError("");

        const token = await user.getIdToken();

        const res = await fetch(
          `/api/student-details?key=${encodeURIComponent(key)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        const json = await res.json();

        if (!res.ok) {
          throw new Error(
            json.error || "Unable to load student."
          );
        }

        setData(json);
      } catch (e: any) {
        setError(
          e.message || "Unable to load student details."
        );
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [key, router]);

  if (loading) {
    return (
      <main className="container">
        <p>Loading student profile...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="container">
        <button
          className="btn secondary"
          onClick={() => router.back()}
        >
          ← Back
        </button>

        <p role="alert">{error}</p>
      </main>
    );
  }

  if (!data?.student || !data?.summary || !data?.reports) {
    return (
      <main className="container">
        <button
          className="btn secondary"
          onClick={() => router.back()}
        >
          ← Back
        </button>

        <p className="muted">
          Student information is unavailable.
        </p>
      </main>
    );
  }

  const s = data.student;
  const x = data.summary;

  // Attendance Counts
  const attendanceAbsent = Math.max(
    0,
    x.sessionsTotal - x.sessionsAttended
  );

  const attendanceItems = [
    {
      label: "Attended",
      value: x.sessionsAttended,
    },
    {
      label: "Absent",
      value: attendanceAbsent,
    },
  ];

  // Quiz Counts
  const quizItems = countBy(
    data.reports.quiz,
    ["Status"],
    "Quiz Record"
  );

  // Problem Statement Counts
  const problemItems = countBy(
    data.reports.problem_submissions,
    [
      "Submission Status",
      "Assignment Status",
      "Status",
    ],
    "Submitted"
  );

  // Feedback Counts
  const feedbackItems = countBy(
    data.reports.live_feedback,
    [
      "Rating",
      "Feedback Rating",
      "feedbackRating",
    ],
    "No rating"
  );

  // Overall Activity Counts
  const activityItems = [
    {
      label: "Attendance records",
      value: data.reports.attendance.length,
    },
    {
      label: "Quiz records",
      value: data.reports.quiz.length,
    },
    {
      label: "Problem submissions",
      value: data.reports.problem_submissions.length,
    },
    {
      label: "Feedback records",
      value: data.reports.live_feedback.length,
    },
  ];

  // Performance Summary Cards
  const cards = [
    ["Quizzes attended", `${x.quizAttended} / ${x.quizTotal}`],
    ["Quizzes not attended", x.quizNotAttended],
    [
      "Sessions attended",
      `${x.sessionsAttended} / ${x.sessionsTotal}`,
    ],
    ["Session feedback submitted", x.feedbackCount],
    ["Problem statements enrolled", x.problemEnrolled],
    ["Problem statements completed", x.problemCompleted],
  ];

  return (
    <main
      className="container"
      style={{
        paddingTop: 24,
        paddingBottom: 40,
      }}
    >
      <button
        className="btn secondary"
        onClick={() => router.back()}
      >
        ← Back to Students
      </button>

      {/* Student Basic Details */}
      <div className="card" style={{ marginTop: 16 }}>
        <h1>{s.name || "Student Profile"}</h1>

        <p className="muted">
          Complete academic activity and performance overview
        </p>

        {/* Responsive Student Information Grid */}
        <div
          className="grid"
          style={{
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
            gap: 20,
            marginTop: 20,
          }}
        >
          {Object.entries({
            Email: s.email,
            "Roll No.": s.rollNo,
            Mobile: s.mobile,
            College: s.college,
            Course: s.course,
            Branch: s.branch,
            Year: s.year,
            Semester: s.semester,
            Section: s.section,
          }).map(([k, v]: any) => (
            <div
              key={k}
              style={{ minWidth: 0 }}
            >
              <small
                className="muted"
                style={{
                  display: "block",
                  marginBottom: 6,
                }}
              >
                {k}
              </small>

              <div
                style={{
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                  lineHeight: 1.5,
                }}
              >
                {v || "—"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Performance Summary Cards */}
      <div
        className="grid"
        style={{
          gridTemplateColumns:
            "repeat(auto-fit,minmax(170px,1fr))",
          marginTop: 16,
          gap: 16,
        }}
      >
        {cards.map(([k, v]: any) => (
          <div className="card" key={k}>
            <div className="muted">{k}</div>
            <div className="stat">{v}</div>
          </div>
        ))}
      </div>

      {/* Count Charts */}
      <div
        className="grid"
        style={{
          gridTemplateColumns:
            "repeat(auto-fit,minmax(min(100%, 300px),1fr))",
          gap: 16,
          marginTop: 16,
        }}
      >
        <CountBarChart
          title="Attendance Counts"
          items={attendanceItems}
        />

        <CountBarChart
          title="Quiz Status Counts"
          items={quizItems}
        />

        <CountBarChart
          title="Problem Statement Status Counts"
          items={problemItems}
        />

        <CountPieChart
          title="Live Session Feedback Counts"
          items={feedbackItems}
        />

        <CountBarChart
          title="Overall Student Activity Counts"
          items={activityItems}
        />
      </div>

      {/* Detailed Report Tables */}
      {Object.keys(labels).map((type) => (
        <section
          className="card"
          key={type}
          style={{ marginTop: 16 }}
        >
          <h2>{labels[type]}</h2>
          <Table rows={data.reports[type]} />
        </section>
      ))}
    </main>
  );
}

// Suspense Wrapper for useSearchParams
export default function StudentDetailsPage() {
  return (
    <Suspense
      fallback={
        <main className="container">
          <p>Loading student profile...</p>
        </main>
      }
    >
      <StudentDetailsContent />
    </Suspense>
  );
}
