# TalentFarm HOD Management Portal — Realtime Database Edition

## Included
- Email/password login for Admin and HOD using Firebase Authentication.
- Firebase Realtime Database only. Cloud Firestore is not used.
- Admin-only Excel import API and HOD account creation API.
- Each HOD has exactly one college/course/branch/year/semester/section mapping.
- HOD student data is stored under a mapping-specific Realtime Database path and protected by Realtime Database Security Rules plus server-issued custom claims.
- Duplicate Roll Numbers are preserved because each worksheet row has its own stable row-based record ID.
- Timestamp and Gender fields are retained.
- Password reset email through Firebase Authentication.

## 1. Install and run locally
```bash
npm install
cp .env.example .env.local
npm run dev
```

## 2. Firebase setup
1. Open Firebase Console and select your project.
2. Enable Authentication → Sign-in method → Email/Password.
3. Create or open **Realtime Database**. Copy its database URL (for example `https://PROJECT-ID-default-rtdb.firebaseio.com`).
4. Register a Firebase Web App and copy its `apiKey`, `authDomain`, `projectId`, and `appId` values.
5. In Project settings → Service accounts, generate a service-account private key. Keep it secret.
6. Add the values to `.env.local` using the names in `.env.example`. Set both `NEXT_PUBLIC_FIREBASE_DATABASE_URL` and `FIREBASE_DATABASE_URL` to the exact Realtime Database URL.
7. In Realtime Database → Rules, publish the contents of `database.rules.json`.
8. No Cloud Firestore database or Firestore API is required by this project.

## 3. Create the first Admin
Run this on a trusted local machine after `.env.local` is configured:
```bash
npm run admin:create
```
Enter an email you control, display name and a temporary password of at least 12 characters. The script creates the Firebase Authentication account if needed, assigns the server-side `{ role: "admin" }` custom claim, and writes `users/{uid}` in Realtime Database. If the Auth user already exists, its password is not changed; the script assigns the Admin role to that account. Only use an account you control.

## 4. Data structure
```text
users/
  {uid}/
    role: admin | hod
    name, email, college, course, branch, year, semester, section

students/
  {mappingKey}/
    {recordId}/
      timestamp, rollNo, name, email, mobile, gender,
      college, course, branch, year, semester, section
```

`mappingKey` is a deterministic encoding of the six HOD mapping fields. HOD custom claims include that key, and Realtime Database rules allow the HOD to read only that mapping's student branch. Admin can read all users and student branches. Client-side writes are denied; privileged writes go through Admin-SDK API routes after verifying the Admin ID token.

## 5. Excel columns
Required: `Roll No`, `Name`, `College`, `Branch`.
Optional and preserved: `Timestamp`, `Mobile Number`, `Email ID`, `Gender`, `Course`, `Year`, `Semester`, `Section`.
The first worksheet is imported. Every worksheet row is retained, including repeated Roll Numbers. Each row receives a stable row-based record ID, so repeat imports of the same file update the same records if row order is unchanged. The import endpoint accepts up to 4,000 rows per request.

## 6. Vercel deployment
Add these Environment Variables in Vercel (Production and Preview as needed):
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_DATABASE_URL`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`
- `FIREBASE_DATABASE_URL`

Never prefix service-account variables with `NEXT_PUBLIC_`. Never commit `.env.local` or the service-account JSON/private key. Redeploy after changing environment variables.

## 7. Security and operational notes
- Admin APIs verify Firebase ID tokens and require the `role=admin` custom claim.
- HOD mapping is embedded in server-issued custom claims; HOD cannot modify their own mapping.
- Realtime Database rules restrict HOD reads to the exact mapping-specific student path.
- Admin SDK bypasses Realtime Database rules, so API routes explicitly verify the Admin claim.
- When changing an HOD mapping, update both its profile and custom claims; ask the HOD to sign out and back in to refresh the ID token.
- The service account private key must remain server-side. Do not expose it in browser code or GitHub.


## HOD self-registration (V5 update)
HODs now register themselves at `/register` using only name, email, password, college and branch. Admin no longer creates HOD accounts. After registration, the server assigns the `hod` role and a college+branch mapping claim. HODs can read only the matching `students/{collegeKey~branchKey}` group.

**Important migration:** This version groups student records by College + Branch (not the previous six-field mapping). After deploying this version, Admin must upload the complete Excel file again so records are written under the new paths. Existing HODs should sign out and register again with the new version; old HOD custom claims use the previous mapping format.


### Roll Number formatting
The Excel importer reads worksheet values in raw mode and converts Roll No to a string before upload. Numeric roll numbers such as `251001009097` are therefore stored and displayed as text, not reformatted as scientific notation. If the source workbook has already rounded a value or lost leading zeros, restore the correct value in the source Excel file before importing.


## Admin student record management
The Admin dashboard supports individual student CRUD operations:
- Add a student manually.
- Edit an existing student's details.
- Delete a student after a confirmation prompt.
- Search student records by roll number, name, email, college, course or branch.
- Excel import remains available.

All create, update and delete operations are handled by `/api/admin/students`. The API verifies the Firebase ID token and requires the server-issued `role=admin` custom claim. Student records are stored under the same academic mapping key used by the import and faculty access system. If an edited student changes academic mapping fields, the record is moved to the corresponding mapping path.


## Faculty / HOD student search
The shared HOD and Faculty Coordinator dashboard includes a live search box. It searches roll number, student name, email, mobile, college, course, branch, year, semester and section. Search combines with the existing Year and Section filters; Clear resets all three.
