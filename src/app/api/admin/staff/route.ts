
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { academicOptions, mappingKey, unique } from "@/lib/options";

export const runtime = "nodejs";

type StaffRole = "hod" | "principal" | "faculty_coordinator";

type Assignment = {
  branch: string;
  year: string;
  semester: string;
  sections: string[];
};

async function requireAdmin(req: NextRequest) {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7).trim()
    : "";

  if (!token) throw new Error("Unauthorized");

  const decoded = await adminAuth().verifyIdToken(token);

  if (decoded.role !== "admin") {
    throw new Error("Admin access required.");
  }

  return decoded;
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function buildStaffProfile(
  body: any,
  uid: string,
  existing?: any
) {
  const name = text(body.name);
  const email = text(body.email).toLowerCase();
  const role = text(body.role) as StaffRole;
  const college = text(body.college);
  const course = text(body.course);

  if (!name || !email || !college) {
    throw new Error("Name, email and college are required.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  if (!["hod", "principal", "faculty_coordinator"].includes(role)) {
    throw new Error(
      "Select HOD, Principal or Faculty Coordinator."
    );
  }

  const collegeRows = academicOptions.filter(
    (row) => row.college === college
  );

  if (!collegeRows.length) {
    throw new Error(
      "Select a college available in the approved academic options."
    );
  }

  const profile: Record<string, any> = {
    uid,
    name,
    email,
    role,
    college,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: existing?.createdBy || "admin",
  };

  const mappings: any[] = [];

  if (role === "principal") {
    delete profile.course;
    delete profile.branch;
    delete profile.assignments;
  } else {
    if (!course) {
      throw new Error(
        "Course is required for HOD and Faculty Coordinator."
      );
    }

    const courseRows = collegeRows.filter(
      (row) => row.course === course
    );

    if (!courseRows.length) {
      throw new Error(
        "The selected course is not available for this college."
      );
    }

    profile.course = course;

    if (role === "hod") {
      const branch = text(body.branch);
      const branches = unique(
        courseRows.map((row) => row.branch)
      );

      if (!branch || !branches.includes(branch)) {
        throw new Error("Select a valid branch for the HOD.");
      }

      const rows = courseRows.filter(
        (row) => row.branch === branch
      );

      if (!rows.length) {
        throw new Error(
          "No academic mapping found for this HOD branch."
        );
      }

      profile.branch = branch;
      mappings.push(...rows);
      delete profile.assignments;
    } else {
      const rawAssignments: any[] = Array.isArray(body.assignments)
        ? body.assignments
        : [];

      if (!rawAssignments.length) {
        throw new Error(
          "Add at least one Faculty Coordinator assignment."
        );
      }

      const assignments: Assignment[] = [];

      for (const raw of rawAssignments) {
        const branch = text(raw.branch);
        const year = text(raw.year);
        const semester = text(raw.semester);

        // Explicit string[] type fixes the TypeScript error.
        const sections: string[] = Array.isArray(raw.sections)
          ? raw.sections
              .map((value: unknown) => text(value))
              .filter((value: string) => Boolean(value))
          : [];

        if (!branch || !year || !semester) {
          throw new Error(
            "Each Faculty Coordinator assignment needs Branch, Year and Semester."
          );
        }

        const candidates = courseRows.filter(
          (row) =>
            row.branch === branch &&
            row.year === year &&
            row.semester === semester
        );

        if (!candidates.length) {
          throw new Error(
            `Academic combination not found: ${branch}, ${year}, ${semester}.`
          );
        }

        const availableSections: string[] = unique(
          candidates.map((row) => text(row.section))
        );

        if (
          availableSections.length &&
          (
            !sections.length ||
            sections.some(
              (section: string) =>
                !availableSections.includes(section)
            )
          )
        ) {
          throw new Error(
            `Select valid section(s) for ${branch}, ${year}, ${semester}.`
          );
        }

        if (availableSections.length) {
          for (const section of sections) {
            const match = candidates.find(
              (row) => row.section === section
            );

            if (match) {
              mappings.push(match);
            }
          }
        } else {
          mappings.push(...candidates);
        }

        assignments.push({
          branch,
          year,
          semester,
          sections,
        });
      }

      profile.assignments = assignments;
      delete profile.branch;
    }
  }

  const mappingKeys = [
    ...new Set(mappings.map(mappingKey)),
  ];

  profile.mappingKeys = mappingKeys;

  return { profile, mappingKeys };
}

export async function POST(req: NextRequest) {
  let createdUid = "";

  try {
    const decoded = await requireAdmin(req);
    const body = await req.json();
    const action = text(body.action);

    const auth = adminAuth();
    const db = adminDb();

    // CREATE STAFF
    if (action === "create") {
      const password = String(body.password || "");

      if (password.length < 10) {
        return NextResponse.json(
          {
            error: "Password must contain at least 10 characters.",
          },
          { status: 400 }
        );
      }

      const email = text(body.email).toLowerCase();
      const name = text(body.name);

      const user = await auth.createUser({
        email,
        displayName: name,
        password,
        emailVerified: false,
        disabled: false,
      });

      createdUid = user.uid;

      const { profile, mappingKeys } = buildStaffProfile(
        body,
        user.uid
      );

      profile.createdBy = decoded.uid;

      await auth.setCustomUserClaims(user.uid, {
        role: profile.role,
        mappingKeys: Object.fromEntries(
          mappingKeys.map((key) => [key, true])
        ),
      });

      await db.ref(`users/${user.uid}`).set(profile);

      return NextResponse.json({
        ok: true,
        uid: user.uid,
        message: "Staff account created.",
      });
    }

    // UPDATE STAFF
    if (action === "update") {
      const uid = text(body.uid);

      if (!uid || uid === decoded.uid) {
        return NextResponse.json(
          { error: "Invalid staff account." },
          { status: 400 }
        );
      }

      const existingUser = await auth.getUser(uid);

      const existingProfileSnap = await db
        .ref(`users/${uid}`)
        .get();

      const existingProfile = existingProfileSnap.val() || {};

      if (
        ![
          "hod",
          "principal",
          "faculty_coordinator",
        ].includes(existingProfile.role)
      ) {
        return NextResponse.json(
          {
            error:
              "Only HOD, Principal and Faculty Coordinator accounts can be edited here.",
          },
          { status: 400 }
        );
      }

      const update: {
        email?: string;
        displayName?: string;
        password?: string;
      } = {
        email: text(body.email).toLowerCase(),
        displayName: text(body.name),
      };

      if (body.password) {
        const password = String(body.password);

        if (password.length < 10) {
          throw new Error(
            "New password must contain at least 10 characters."
          );
        }

        update.password = password;
      }

      const { profile, mappingKeys } = buildStaffProfile(
        body,
        uid,
        existingProfile
      );

      await auth.updateUser(uid, update);

      const priorClaims = existingUser.customClaims || {};

      await auth.setCustomUserClaims(uid, {
        ...priorClaims,
        role: profile.role,
        mappingKeys: Object.fromEntries(
          mappingKeys.map((key) => [key, true])
        ),
      });

      await db.ref(`users/${uid}`).set(profile);

      return NextResponse.json({
        ok: true,
        uid,
        message: "Staff account updated.",
      });
    }

    // DELETE STAFF
    if (action === "delete") {
      const uid = text(body.uid);

      if (!uid || uid === decoded.uid) {
        return NextResponse.json(
          {
            error: "You cannot delete your own admin account.",
          },
          { status: 400 }
        );
      }

      const profileSnap = await db.ref(`users/${uid}`).get();
      const profile = profileSnap.val();

      if (
        !profile ||
        ![
          "hod",
          "principal",
          "faculty_coordinator",
        ].includes(profile.role)
      ) {
        return NextResponse.json(
          {
            error:
              "Staff account not found or role cannot be deleted here.",
          },
          { status: 404 }
        );
      }

      await auth.deleteUser(uid);
      await db.ref(`users/${uid}`).remove();

      return NextResponse.json({
        ok: true,
        message: "Staff account deleted.",
      });
    }

    return NextResponse.json(
      { error: "Unknown action." },
      { status: 400 }
    );
  } catch (error: any) {
    if (createdUid) {
      try {
        await adminAuth().deleteUser(createdUid);
        await adminDb()
          .ref(`users/${createdUid}`)
          .remove();
      } catch {
        // Best-effort cleanup if account creation failed part-way through.
      }
    }

    const code = error?.code;

    const message =
      code === "auth/email-already-exists"
        ? "An account with this email already exists."
        : code === "auth/user-not-found"
          ? "Staff account was not found in Firebase Authentication."
          : error?.message || "Staff operation failed.";

    const status =
      message === "Unauthorized"
        ? 401
        : message === "Admin access required."
          ? 403
          : 400;

    return NextResponse.json(
      { error: message },
      { status }
    );
  }
}
