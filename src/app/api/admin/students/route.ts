
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { mappingKey } from "@/lib/options";

export const runtime = "nodejs";

async function requireAdmin(req: NextRequest) {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!token) {
    throw new Error("Unauthorized");
  }

  const decoded = await adminAuth().verifyIdToken(token);

  if (decoded.role !== "admin") {
    throw new Error("Admin access required");
  }
}

function cleanStudent(input: any) {
  const fields = [
    "recordId",
    "timestamp",
    "rollNo",
    "name",
    "email",
    "mobile",
    "gender",
    "college",
    "course",
    "branch",
    "year",
    "semester",
    "section"
  ];

  const result: Record<string, string> = {};

  for (const field of fields) {
    result[field] = String(input?.[field] ?? "").trim();
  }

  result.branch = result.branch || "General";

  for (const field of [
    "recordId",
    "rollNo",
    "name",
    "college",
    "course",
    "year"
  ]) {
    if (!result[field]) {
      throw new Error(`${field} is required.`);
    }
  }

  return result;
}

export async function POST(req: NextRequest) {
  try {
    // Verify Admin authentication
    await requireAdmin(req);

    const body = await req.json();
    const action = String(body.action || "");
    const db = adminDb().ref();

    // =====================================
    // 1. ADD STUDENT
    // =====================================
    if (action === "create") {
      const student = cleanStudent(body.student);

      const key = mappingKey(student);

      await db.child(
        `students/${key}/${student.recordId}`
      ).set({
        ...student,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      return NextResponse.json({
        ok: true,
        message: "Student added successfully.",
        student
      });
    }

    // =====================================
    // 2. UPDATE STUDENT
    // =====================================
    if (action === "update") {
      const oldStudent = cleanStudent(body.oldStudent);
      const student = cleanStudent(body.student);

      const oldPath =
        `students/${mappingKey(oldStudent)}/${oldStudent.recordId}`;

      const newPath =
        `students/${mappingKey(student)}/${student.recordId}`;

      const now = new Date().toISOString();

      const updates: Record<string, any> = {};

      // Move record if academic mapping changes
      if (oldPath !== newPath) {
        updates[oldPath] = null;
      }

      updates[newPath] = {
        ...student,
        updatedAt: now
      };

      await db.update(updates);

      return NextResponse.json({
        ok: true,
        message: "Student updated successfully.",
        student
      });
    }

    // =====================================
    // 3. DELETE SINGLE STUDENT
    // =====================================
    if (action === "delete") {
      const student = cleanStudent(body.student);

      const path =
        `students/${mappingKey(student)}/${student.recordId}`;

      await db.child(path).remove();

      return NextResponse.json({
        ok: true,
        message: "Student deleted successfully."
      });
    }

    // =====================================
    // 4. DELETE SCIENTIFIC NOTATION ROLL NOS
    // =====================================
    if (action === "cleanupScientificRollNumbers") {
      const snapshot = await db.child("students").get();

      const tree = snapshot.val() || {};

      const updates: Record<string, null> = {};

      let count = 0;

      const scientificNotation =
        /^\s*[+-]?\d+(?:\.\d+)?e[+-]?\d+\s*$/i;

      const deletedRecords: Array<{
        rollNo: string;
        name: string;
        college: string;
      }> = [];

      for (const [groupKey, groupValue] of Object.entries(tree)) {
        const group = groupValue as Record<string, any>;

        for (const [recordId, student] of Object.entries(group)) {
          const rollNo = String(
            student?.rollNo ?? ""
          ).trim();

          if (scientificNotation.test(rollNo)) {
            updates[
              `students/${groupKey}/${recordId}`
            ] = null;

            count++;

            deletedRecords.push({
              rollNo,
              name: String(student?.name ?? ""),
              college: String(student?.college ?? "")
            });
          }
        }
      }

      // Delete matching records
      if (count > 0) {
        await db.update(updates);
      }

      return NextResponse.json({
        ok: true,
        count,
        deletedRecords,
        message: `${count} scientific notation records deleted successfully.`
      });
    }

    // =====================================
    // UNKNOWN ACTION
    // =====================================
    return NextResponse.json(
      { error: "Unknown action." },
      { status: 400 }
    );

  } catch (error: any) {
    const message =
      error?.message || "Student operation failed.";

    const status =
      message === "Unauthorized"
        ? 401
        : message === "Admin access required"
        ? 403
        : 400;

    return NextResponse.json(
      { error: message },
      { status }
    );
  }
}
