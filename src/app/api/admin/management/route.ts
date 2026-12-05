import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let createdUid = "";
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const decoded = await adminAuth().verifyIdToken(token);
    if (decoded.role !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
    const body = await req.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !email || password.length < 10) return NextResponse.json({ error: "Enter name, email and a password of at least 10 characters." }, { status: 400 });
    const user = await adminAuth().createUser({ displayName: name, email, password, emailVerified: false, disabled: false });
    createdUid = user.uid;
    await adminAuth().setCustomUserClaims(user.uid, { role: "management" });
    await adminDb().ref(`users/${user.uid}`).set({ uid: user.uid, name, email, role: "management", createdAt: new Date().toISOString(), createdBy: decoded.uid });
    return NextResponse.json({ ok: true, message: "Management account created successfully." });
  } catch (error: any) {
    if (createdUid) {
      try { await adminAuth().deleteUser(createdUid); } catch { /* cleanup best effort */ }
    }
    const message = error?.code === "auth/email-already-exists" ? "An account with this email already exists." : error?.message || "Could not create Management account.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
