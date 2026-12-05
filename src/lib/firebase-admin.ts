import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
function adminApp(){ if(getApps().length)return getApps()[0]; const privateKey=process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n"); if(!process.env.FIREBASE_PROJECT_ID||!process.env.FIREBASE_CLIENT_EMAIL||!privateKey||!process.env.FIREBASE_DATABASE_URL)throw new Error("Firebase Admin environment variables are missing."); return initializeApp({credential:cert({projectId:process.env.FIREBASE_PROJECT_ID,clientEmail:process.env.FIREBASE_CLIENT_EMAIL,privateKey}),databaseURL:process.env.FIREBASE_DATABASE_URL}); }
export const adminAuth=()=>getAuth(adminApp()); export const adminDb=()=>getDatabase(adminApp());
