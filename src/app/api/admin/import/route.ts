import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { mappingKey } from "@/lib/options";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "admin") {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const rows = body.students;
    if (!Array.isArray(rows) || !rows.length) {
      return NextResponse.json({ error: "No student rows received." }, { status: 400 });
    }
    if (rows.length > 4000) {
      return NextResponse.json({ error: "Maximum 4,000 rows per upload." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    const timestamp = new Date().toISOString();
    const seen = new Set<string>();

    for (const s of rows) {
      const recordId = String(s.recordId || "").trim();
      if (!recordId) throw new Error("Each row needs a recordId.");
      for (const field of ["rollNo", "name", "college", "course", "year"]) {
        if (!String(s[field] ?? "").trim()) throw new Error(`Student row is missing ${field}.`);
      }

      // Avoid duplicate record paths within one uploaded workbook.
      const key = mappingKey(s);
      const path = `students/${key}/${recordId}`;
      if (seen.has(path)) throw new Error(`Duplicate student row found for Roll No ${s.rollNo}.`);
      seen.add(path);

      updates[path] = {
        ...s,
        recordId,
        branch: String(s.branch || "General").trim(),
        updatedAt: timestamp,
      };
    }

    await adminDb().ref().update(updates);
    return NextResponse.json({ ok: true, count: rows.length, message: "TalentFarm Master Data imported." });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Import failed" }, { status: 400 });
  }
}
