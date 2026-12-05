
"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { REPORT_CONFIG, type ReportType } from "@/lib/report-config";
import * as XLSX from "xlsx";
import TablePagination, { TABLE_PAGE_SIZE } from "@/components/TablePagination";

type ReportRow = {
  id: string;
  [key: string]: any;
};

export default function ReportsPanel() {
  const [reportType, setReportType] =
    useState<ReportType>("attendance");

  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);

  async function loadReport() {
    const user = auth.currentUser;

    if (!user) {
      setError("Please login again.");
      return;
    }

    setLoading(true);
    setError("");
    setRows([]);
    setPage(1);
    setLoaded(false);

    try {
      const token = await user.getIdToken();

      const response = await fetch(
        `/api/reports/data?type=${encodeURIComponent(reportType)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load report.");
      }

      setRows(data.rows || []);
      setLoaded(true);
    } catch (err: any) {
      setError(err.message || "Report loading failed.");
    } finally {
      setLoading(false);
    }
  }

  function downloadExcel() {
    if (!rows.length) return;

    const headers = REPORT_CONFIG[reportType].headers;

    const exportRows = rows.map((row) => {
      const result: Record<string, string> = {};

      headers.forEach((header) => {
        result[header] = String(row[header] ?? "");
      });

      return result;
    });

    const worksheet = XLSX.utils.json_to_sheet(exportRows, {
      header: [...headers]
    });

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "Report"
    );

    XLSX.writeFile(
      workbook,
      `TalentFarm_${reportType}_Report.xlsx`
    );
  }

  const headers = REPORT_CONFIG[reportType].headers;
  const paginatedRows = rows.slice((page - 1) * TABLE_PAGE_SIZE, page * TABLE_PAGE_SIZE);

  return (
    <section className="card">
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 12
      }}>
        <div>
          <h2>Reports</h2>
          <p className="muted">
            View your authorized academic reports.
          </p>
        </div>

        {loaded && rows.length > 0 && (
          <button
            className="btn secondary"
            onClick={downloadExcel}
          >
            Download Excel
          </button>
        )}
      </div>

      <div style={{
        display: "flex",
        gap: 12,
        flexWrap: "wrap",
        marginTop: 16
      }}>
        <label className="field" style={{ flex: 1 }}>
          Select Report

          <select
            value={reportType}
            onChange={(e) => {
              setReportType(e.target.value as ReportType);
              setRows([]);
              setPage(1);
              setLoaded(false);
              setError("");
            }}
          >
            {Object.entries(REPORT_CONFIG).map(
              ([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              )
            )}
          </select>
        </label>

        <button
          className="btn"
          onClick={loadReport}
          disabled={loading}
          style={{ alignSelf: "end" }}
        >
          {loading ? "Loading..." : "View Report"}
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {loaded && (
        <>
          <div style={{ margin: "18px 0" }}>
            <strong>{rows.length}</strong>{" "}
            records found
          </div>

          {rows.length === 0 ? (
            <p className="muted">
              No records available for this report.
            </p>
          ) : (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>S.No.</th>
                    {headers.map((header) => (
                      <th key={header}>{header}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {paginatedRows.map((row, index) => (
                    <tr key={row.id || index}>
                      <td>{(page - 1) * TABLE_PAGE_SIZE + index + 1}</td>

                      {headers.map((header) => (
                        <td key={header}>
                          {String(row[header] ?? "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <TablePagination page={page} totalItems={rows.length} onPageChange={setPage} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
