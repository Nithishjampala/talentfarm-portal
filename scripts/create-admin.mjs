import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const required = ["FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY", "FIREBASE_DATABASE_URL"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in .env.local`);
    process.exit(1);
  }
}
const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n");
const app = getApps().length ? getApps()[0] : initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey,
  }),
  databaseURL: process.env.FIREBASE_DATABASE_URL,
});
const auth = getAuth(app);
const db = getDatabase(app);
const rl = readline.createInterface({ input, output });

try {
  const email = (await rl.question("Admin email: ")).trim().toLowerCase();
  const name = (await rl.question("Admin display name: ")).trim() || "TalentFarm Admin";
  const password = await rl.question("Temporary password (min 12 characters): ");
  if (!email || !password || password.length < 12) throw new Error("Enter a valid email and a password of at least 12 characters.");

  let user;
  try {
    user = await auth.getUserByEmail(email);
    console.log("An Auth user with this email already exists; assigning the Admin role to that account. Its password will not be changed.");
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw err;
    user = await auth.createUser({ email, password, displayName: name, emailVerified: false });
  }

  await auth.setCustomUserClaims(user.uid, { ...(user.customClaims || {}), role: "admin" });
  await db.ref(`users/${user.uid}`).update({
    uid: user.uid,
    role: "admin",
    name,
    email,
    updatedAt: new Date().toISOString(),
  });

  console.log(`Admin provisioned successfully: ${email}`);
  console.log("Sign in through the TalentFarm portal. Change the temporary password after first login.");
} catch (err) {
  console.error("Admin provisioning failed:", err.message || err);
  process.exitCode = 1;
} finally {
  rl.close();
}
