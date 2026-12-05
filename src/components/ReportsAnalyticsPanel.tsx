"use client";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

type ReportType = "attendance" | "quiz" | "problem_submissions" | "live_feedback";
type Row = Record<string, any>;
const REPORTS: { type: ReportType; label: string }[] = [
  { type: "attendance", label: "Attendance" },
  { type: "quiz", label: "Quiz" },
  { type: "problem_submissions", label: "Problem submissions" },
  { type: "live_feedback", label: "Live session feedback" },
];

function norm(value: unknown) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}
function field(row: Row, aliases: string[]) {
  const keys = Object.keys(row);
  const wanted = aliases.map(norm);
  const key = keys.find((k) => wanted.includes(norm(k)));
  return key ? row[key] : "";
}
function number(value: unknown): number | null {
  const match = String(value ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
function percent(row: Row, type: ReportType): number | null {
  const raw = type === "attendance"
    ? field(row, ["Att % by Sessions", "Att% by Hours", "Attendance %"])
    : type === "quiz"
      ? field(row, ["Score"])
      : type === "live_feedback"
        ? field(row, ["Rating"])
        : field(row, ["Average Rating"]);
  const n = number(raw);
  if (n === null) return null;
  if (type === "attendance" && n >= 0 && n <= 1) return n * 100;
  return n;
}
export function BarList({ title, items, suffix = "%" }: { title: string; items: { label: string; value: number }[]; suffix?: string }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return <section className="analyticsChart">
    <h3>{title}</h3>
    {items.length ? <div className="analyticsBars">
      {items.map((item) => <div className="analyticsBarRow" key={item.label}>
        <span className="analyticsBarLabel" title={item.label}>{item.label}</span>
        <div className="analyticsBarTrack"><div className="analyticsBarFill" style={{ width: `${Math.max(0, Math.min(100, item.value / max * 100))}%` }} /></div>
        <strong>{item.value.toFixed(1)}{suffix}</strong>
      </div>)}
    </div> : <p className="muted small">No usable data in this report yet.</p>}
  </section>;
}


export function CountBarChart({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return <section className="analyticsChart">
    <h3>{title}</h3>
    {items.length ? <div className="analyticsBars">
      {items.map((item) => <div className="analyticsBarRow" key={item.label}>
        <span className="analyticsBarLabel" title={item.label}>{item.label}</span>
        <div className="analyticsBarTrack"><div className="analyticsBarFill" style={{ width: `${Math.max(0, Math.min(100, item.value / max * 100))}%` }} /></div>
        <strong>{item.value.toLocaleString()}</strong>
      </div>)}
    </div> : <p className="muted small">No student records available for this chart.</p>}
  </section>;
}

function PieList({ title, items }: { title: string; items: { label: string; value: number }[] }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const palette = ["#3978d5", "#16a085", "#e0a126", "#bd5b9b", "#8b6bd6", "#d66b48"];
  let cursor = 0;
  const stops = items.map((item, index) => {
    const start = cursor;
    cursor += total ? (item.value / total) * 100 : 0;
    return `${palette[index % palette.length]} ${start}% ${cursor}%`;
  });
  return <section className="analyticsChart">
    <h3>{title}</h3>
    {total > 0 ? <div className="analyticsPieLayout">
      <div className="analyticsPie" role="img" aria-label={`${title}: ${items.map(x => `${x.label} ${x.value}`).join(", ")}`} style={{ background: `conic-gradient(${stops.join(", ")})` }} />
      <ul className="analyticsLegend">{items.map((item, index) => <li key={item.label}><span style={{ background: palette[index % palette.length] }} />{item.label}<strong>{item.value} ({((item.value / total) * 100).toFixed(1)}%)</strong></li>)}</ul>
    </div> : <p className="muted small">No usable category data in this report yet.</p>}
  </section>;
}

export default function ReportsAnalyticsPanel({
  collegeFilter = "all",
  yearFilter,
  sectionFilter,
  semesterFilter,
  courseFilter,
  branchFilter,
  hideFilters = false,
}: {
  collegeFilter?: string;
  yearFilter?: string;
  sectionFilter?: string;
  semesterFilter?: string;
  courseFilter?: string;
  branchFilter?: string;
  hideFilters?: boolean;
}) {
  const [reports, setReports] = useState<Record<string, Row[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState("all");
  const [branch, setBranch] = useState("all");

  useEffect(() => {
    setYear("all");
    setBranch("all");
  }, [collegeFilter]);

  useEffect(() => {
    let alive = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) { if (alive) setLoading(false); return; }
      setLoading(true);
      const token = await user.getIdToken();
      const results = await Promise.all(REPORTS.map(async (report) => {
        try {
          const response = await fetch(`/api/reports/data?type=${report.type}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || `${report.label} unavailable`);
          return { type: report.type, rows: Array.isArray(data.rows) ? data.rows : [], error: "" };
        } catch (error: any) {
          return { type: report.type, rows: [], error: error?.message || `${report.label} unavailable` };
        }
      }));
      if (!alive) return;
      const next: Record<string, Row[]> = {};
      const nextErrors: string[] = [];
      results.forEach((r) => { next[r.type] = r.rows; if (r.error) nextErrors.push(r.error); });
      setReports(next);
      setErrors(nextErrors);
      setLoading(false);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);

  const allRows = Object.values(reports).flat();
  const collegeRows = allRows.filter((r) =>
    collegeFilter === "all" ||
    String(field(r, ["College", "College Name"]) ?? "").trim() === collegeFilter
  );
  const years = Array.from(new Set(collegeRows.map((r) => String(field(r, ["Year"]) ?? "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const branches = Array.from(new Set(collegeRows.map((r) => String(field(r, ["Branch"]) ?? "").trim()).filter(Boolean))).sort();
  const activeYear = yearFilter ?? year;
  const activeSection = sectionFilter ?? "all";
  const activeSemester = semesterFilter ?? "all";
  const activeCourse = courseFilter ?? "all";
  const activeBranch = branchFilter ?? branch;
  const scoped = (type: ReportType) => (reports[type] || []).filter((r) =>
    (collegeFilter === "all" || String(field(r, ["College", "College Name"]) ?? "").trim() === collegeFilter) &&
    (activeYear === "all" || String(field(r, ["Year"]) ?? "").trim() === activeYear) &&
    (activeSection === "all" || String(field(r, ["Section"]) ?? "").trim() === activeSection) &&
    (activeSemester === "all" || String(field(r, ["Semester"]) ?? "").trim() === activeSemester) &&
    (activeCourse === "all" || String(field(r, ["Course"]) ?? "").trim() === activeCourse) &&
    (activeBranch === "all" || String(field(r, ["Branch"]) ?? "").trim() === activeBranch)
  );

  const attendanceRows = scoped("attendance");
  const quizRows = scoped("quiz");
  const submissionRows = scoped("problem_submissions");
  const feedbackRows = scoped("live_feedback");

  const attendanceAverage = useMemo(() => {
    const values = attendanceRows.map((r) => percent(r, "attendance")).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }, [attendanceRows]);
  const quizAverage = useMemo(() => {
    const values = quizRows.map((r) => percent(r, "quiz")).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }, [quizRows]);
  const attendanceByBranch = useMemo(() => {
    const grouped = new Map<string, number[]>();
    attendanceRows.forEach((r) => {
      const b = String(field(r, ["Branch"]) || "Unspecified");
      const v = percent(r, "attendance");
      if (v !== null) grouped.set(b, [...(grouped.get(b) || []), v]);
    });
    return Array.from(grouped, ([label, values]) => ({ label, value: values.reduce((a,b)=>a+b,0)/values.length })).sort((a,b)=>a.label.localeCompare(b.label));
  }, [attendanceRows]);
  const quizByYear = useMemo(() => {
    const grouped = new Map<string, number[]>();
    quizRows.forEach((r) => {
      const y = String(field(r, ["Year"]) || "Unspecified");
      const v = percent(r, "quiz");
      if (v !== null) grouped.set(y, [...(grouped.get(y) || []), v]);
    });
    return Array.from(grouped, ([label, values]) => ({ label, value: values.reduce((a,b)=>a+b,0)/values.length })).sort((a,b)=>a.label.localeCompare(b.label, undefined, {numeric:true}));
  }, [quizRows]);
  const submissionsByStatus = useMemo(() => {
    const grouped = new Map<string, number>();
    submissionRows.forEach((r) => {
      const status = String(field(r, ["Submission Status", "Assignment Status"]) || "Status not provided");
      grouped.set(status, (grouped.get(status) || 0) + 1);
    });
    return Array.from(grouped, ([label, value]) => ({ label, value })).sort((a,b)=>b.value-a.value).slice(0,8);
  }, [submissionRows]);
  const feedbackByRating = useMemo(() => {
    const grouped = new Map<string, number>();
    feedbackRows.forEach((r) => {
      const rating = field(r, ["Rating"]);
      if (String(rating ?? "").trim()) grouped.set(String(rating), (grouped.get(String(rating)) || 0) + 1);
    });
    return Array.from(grouped, ([label, value]) => ({ label: `Rating ${label}`, value })).sort((a,b)=>a.label.localeCompare(b.label, undefined, {numeric:true}));
  }, [feedbackRows]);
  const attendanceDistribution = useMemo(() => {
    const grouped = new Map<string, number>([["Below 50%", 0], ["50–74%", 0], ["75–89%", 0], ["90–100%", 0]]);
    attendanceRows.forEach((r) => {
      const value = percent(r, "attendance");
      if (value === null) return;
      const bucket = value < 50 ? "Below 50%" : value < 75 ? "50–74%" : value < 90 ? "75–89%" : "90–100%";
      grouped.set(bucket, (grouped.get(bucket) || 0) + 1);
    });
    return Array.from(grouped, ([label, value]) => ({ label, value })).filter(x => x.value > 0);
  }, [attendanceRows]);
  const quizDistribution = useMemo(() => {
    const grouped = new Map<string, number>([["Below 40", 0], ["40–59", 0], ["60–79", 0], ["80–100", 0]]);
    quizRows.forEach((r) => {
      const value = percent(r, "quiz");
      if (value === null) return;
      const bucket = value < 40 ? "Below 40" : value < 60 ? "40–59" : value < 80 ? "60–79" : "80–100";
      grouped.set(bucket, (grouped.get(bucket) || 0) + 1);
    });
    return Array.from(grouped, ([label, value]) => ({ label, value })).filter(x => x.value > 0);
  }, [quizRows]);

  return <section className="card reportsAnalytics">
    <div className="sectionHeading">
      <div><h2>Reports &amp; Analytics</h2><p className="muted">Graphs are calculated from the uploaded report records available to your account.</p></div>
      {!hideFilters && <div className="analyticsFilters">
        {yearFilter === undefined && <select aria-label="Filter analytics by year" value={year} onChange={(e)=>setYear(e.target.value)}>
          <option value="all">All years</option>{years.map((y)=><option key={y}>{y}</option>)}
        </select>}
        <select aria-label="Filter analytics by branch" value={branch} onChange={(e)=>setBranch(e.target.value)}>
          <option value="all">All branches</option>{branches.map((b)=><option key={b}>{b}</option>)}
        </select>
      </div>}
    </div>
    {loading ? <p className="muted">Loading report analytics...</p> : <>
      <div className="analyticsKpis">
        <div><span>Attendance average</span><strong>{attendanceAverage === null ? "—" : `${attendanceAverage.toFixed(1)}%`}</strong><small>{attendanceRows.length} records</small></div>
        <div><span>Quiz average score</span><strong>{quizAverage === null ? "—" : `${quizAverage.toFixed(1)}`}</strong><small>{quizRows.length} records</small></div>
        <div><span>Problem submissions</span><strong>{submissionRows.length}</strong><small>Uploaded records</small></div>
        <div><span>Feedback responses</span><strong>{feedbackRows.length}</strong><small>Uploaded records</small></div>
      </div>
      <div className="analyticsGrid">
        <BarList title="Average attendance by branch" items={attendanceByBranch}/>
        <BarList title="Average quiz score by year" items={quizByYear}/>
        <PieList title="Attendance percentage distribution" items={attendanceDistribution}/>
        <PieList title="Quiz score distribution" items={quizDistribution}/>
        <PieList title="Problem submissions by reported status" items={submissionsByStatus}/>
        <PieList title="Live feedback rating distribution" items={feedbackByRating}/>
      </div>
      {errors.length > 0 && <details className="analyticsWarnings"><summary>Some reports could not be included ({errors.length})</summary><ul>{errors.map((e,i)=><li key={i}>{e}</li>)}</ul><p className="small muted">For example, the current Problem Statement report format does not include a Branch column, so branch-scoped HOD access is intentionally restricted by the API.</p></details>}
    </>}
  </section>;
}
