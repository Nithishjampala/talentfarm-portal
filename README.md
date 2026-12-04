# TalentFarm Faculty Portal

Next.js 15 + React 19 + Firebase Authentication + Realtime Database.

## Requirements
- Node.js 20 or newer
- npm
- A Firebase project with Authentication and Realtime Database enabled

## Run locally (Windows PowerShell)

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000.

Fill `.env.local` with your Firebase values before signing in. The Firebase Admin variables are required by protected server API routes. Keep the real `.env.local` private; never commit it or share it publicly.

## Environment variables

| Variable | Source |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Console → Project settings → General → Web app |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase Console → Project settings → General → Web app |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase Console → Project settings → General |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase Console → Project settings → General → Web app |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | Firebase Realtime Database URL |
| `FIREBASE_PROJECT_ID` | Firebase project ID |
| `FIREBASE_CLIENT_EMAIL` | Service account JSON `client_email` |
| `FIREBASE_PRIVATE_KEY` | Service account JSON `private_key` (keep server-only) |
| `FIREBASE_DATABASE_URL` | Firebase Realtime Database URL |

## Roles and pages
- `/admin` — manage student master data, staff list, upload report workbooks.
- `/management` — organization-wide dashboard and report access.
- `/principal` — college-level dashboard and report access.
- `/hod` — assigned academic mapping dashboard and branch-scoped reports.
- `/faculty-coordinator` — assigned academic mapping dashboard and reports.
- `/other` — other staff page.

The Admin Excel upload supports four report types. Download the template from the Admin page and preserve the exact column order:

1. Attendance
2. Quiz Details
3. Problem Statement Submissions
4. Live Session Feedback

Reports are stored separately under `reports/{reportType}` in Realtime Database. The existing `students` master-data path is not overwritten by report imports.

## Report visibility
- Admin and Management: all uploaded report rows.
- Principal: rows matching the Principal profile's college.
- HOD: rows matching the HOD profile's college and branch.
- Faculty Coordinator: rows matching the Coordinator profile's college and configured branch/year/semester/section assignments.
- HOD / Faculty Coordinator: the Problem Statement Submissions schema does not include a Branch column, so the API denies this report for those roles rather than showing unverified cross-branch data.

## Firebase security
Deploy `database.rules.json` to Firebase Realtime Database rules. Review these rules against your final role/mapping setup before production. Server routes use Firebase Admin SDK and verify Firebase ID tokens.

## Build

```powershell
npm run build
npm start
```

## Important
- `.env.local`, service-account JSON files, private keys, and credentials are intentionally not included in this ZIP.
- Do not put Firebase Admin credentials in frontend code or GitHub.
- Test each role with a separate account before production deployment.


## Student Directory updates
- Dashboard section is titled **Student Directory** and the count label is **Students**.
- Directory rows are combined from the four uploaded report types configured in `src/lib/report-config.ts`.
- Matching uses email first and Roll No. only when email is absent.
- Admin-only create, update and hide actions are handled by `/api/admin/unique-students`.
- Management, Principal, HOD and Faculty Coordinator can view the directory according to the report access returned by `/api/reports/data`.
- Principal dashboard includes a **Total HODs** staff count, based on staff records returned by `/api/principal/data`.

## Setup
1. Install dependencies with `npm install`.
2. Create `.env.local` using your own Firebase client and Admin SDK configuration.
3. Confirm Firebase custom claims (`role`) and Realtime Database rules are configured for your deployment.
4. Run `npm run dev` for local development; run `npm run build` before deployment.

The archive intentionally excludes `.env.local`, service-account JSON files, `node_modules`, `.next`, and `.git`. A blank `.env.example` is included as the setup template. Build and live Firebase operations must be verified in your environment.


## Verification notes for this package
- Faculty Coordinator assigned-year and assigned-branch summary cards are calculated from the saved assignments, not from student report rows.
- Faculty Coordinator report and Student Directory filtering honors the saved `sections` array.
- Run `npm ci` and `npm run build` on a machine with npm registry access before deployment. A successful static source syntax pass does not replace a full Next.js production build.
