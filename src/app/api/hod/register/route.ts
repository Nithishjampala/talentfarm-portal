
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { academicOptions, mappingKey, unique } from "@/lib/options";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const h = req.headers.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in again." },
        { status: 401 }
      );
    }

    const decoded = await adminAuth().verifyIdToken(token);

    if (decoded.role) {
      return NextResponse.json(
        {
          error:
            "This account already has a portal role. Please sign in instead.",
        },
        { status: 403 }
      );
    }

    const b = await req.json();

    const role = String(b.role || "");
    const name = String(b.name || "").trim();
    const email = String(decoded.email || "").trim().toLowerCase();

    if (!name || !email) {
      return NextResponse.json(
        { error: "Name and email are required." },
        { status: 400 }
      );
    }

    if (!["hod", "faculty_coordinator", "other"].includes(role)) {
      return NextResponse.json(
        { error: "Select a valid role." },
        { status: 400 }
      );
    }

    let mappings: any[] = [];

    let profile: any = {
      uid: decoded.uid,
      role,
      name,
      email,
      createdAt: new Date().toISOString(),
    };

    if (role !== "other") {
      const college = String(b.college || "").trim();
      const course = String(b.course || "").trim();

      if (!college || !course) {
        return NextResponse.json(
          { error: "Select college and course." },
          { status: 400 }
        );
      }

      if (role === "hod") {
        const branch = String(b.branch || "").trim();

        const matching = academicOptions.filter(
          (o) =>
            o.college === college &&
            o.course === course &&
            o.branch === branch
        );

        if (!matching.length) {
          return NextResponse.json(
            {
              error:
                "Selected branch is not available for this college and course.",
            },
            { status: 400 }
          );
        }

        mappings = matching.map((o) => ({ ...o }));

        profile = {
          ...profile,
          college,
          course,
          branch,
        };
      } else {
        const selections = Array.isArray(b.assignments)
          ? b.assignments
          : [];

        if (!selections.length) {
          return NextResponse.json(
            { error: "Add at least one branch assignment." },
            { status: 400 }
          );
        }

        for (const a of selections) {
          const branch = String(a.branch || "").trim();
          const year = String(a.year || "").trim();
          const semester = String(a.semester || "").trim();

          if (!branch) {
            return NextResponse.json(
              { error: "Select branch for every assignment." },
              { status: 400 }
            );
          }

          if (!year) {
            return NextResponse.json(
              { error: "Select year for every assignment." },
              { status: 400 }
            );
          }

          const candidates = academicOptions.filter(
            (o) =>
              o.college === college &&
              o.course === course &&
              o.branch === branch &&
              o.year === year &&
              (!semester || o.semester === semester)
          );

          if (!candidates.length) {
            return NextResponse.json(
              {
                error:
                  "One of the selected academic combinations is not available.",
              },
              { status: 400 }
            );
          }

          const availableSections = unique(
            candidates.map((o) => o.section)
          );

          const chosen: string[] = Array.isArray(a.sections)
            ? a.sections.map((section: unknown) => String(section))
            : [];

          if (availableSections.length) {
            if (!chosen.length) {
              return NextResponse.json(
                {
                  error:
                    "Select at least one section for every assignment that has section options.",
                },
                { status: 400 }
              );
            }

            const sections: string[] = chosen;

            if (
              sections.some(
                (s: string) => !availableSections.includes(s)
              )
            ) {
              return NextResponse.json(
                { error: "Invalid section selection." },
                { status: 400 }
              );
            }

            for (const section of sections) {
              const item = candidates.find(
                (o) => o.section === section
              );

              if (item) {
                mappings.push(item);
              }
            }
          } else {
            mappings.push(candidates[0]);
          }
        }

        profile = {
          ...profile,
          college,
          course,
          assignments: selections,
        };
      }
    }

    const mappingKeys = [...new Set(mappings.map(mappingKey))];

    profile.mappingKeys = mappingKeys;

    const user = await adminAuth().getUser(decoded.uid);

    await adminAuth().setCustomUserClaims(decoded.uid, {
      ...(user.customClaims || {}),
      role,
      mappingKeys: Object.fromEntries(
        mappingKeys.map((k) => [k, true])
      ),
    });

    await adminDb()
      .ref(`users/${decoded.uid}`)
      .set(profile);

    return NextResponse.json({
      ok: true,
      role,
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || "Registration failed." },
      { status: 400 }
    );
  }
}
