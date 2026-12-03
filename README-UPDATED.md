# TalentFarm updated portal

## Included changes
- Fixed the public registration page and the `/api/hod/register` endpoint mismatch.
- Added Principal registration and college-scoped Principal dashboard.
- Added separate Faculty Coordinator dashboard route.
- Added Management login, dashboard, and Admin-only account creation.
- Added server-verified API routes for Principal and Management data.
- Main login now routes each role to its correct dashboard.
- Preserved the existing Admin student/Excel workflow and HOD dashboard.

## Run locally
1. Copy `.env.example` to `.env.local`.
2. Fill in your own Firebase client and Firebase Admin environment values.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open `http://localhost:3000`.

## Routes
- `/` — Login
- `/register` — HOD, Faculty Coordinator, Principal, Other registration
- `/hod` — HOD dashboard
- `/faculty-coordinator` — Faculty Coordinator dashboard
- `/principal` — Principal dashboard
- `/other` — Other staff dashboard
- `/admin` — Admin dashboard
- `/admin/management` — Admin-only Management account creation
- `/management-login` — Management login
- `/management` — Management dashboard

Management accounts are provisioned by an Admin only. Principal self-registration is enabled as requested; note that public self-registration does not independently verify that the registrant is actually the Principal of the selected college. For production, add an institutional verification step if that is required.

Firebase Realtime Database rules keep Principal and Management reads server-side through Firebase Admin API routes. Their dashboards do not need broad client database read permissions.

## Security
- `.env.local`, service-account JSON/private keys, and Git history are intentionally not included in this ZIP.
- Never commit `.env.local`.
- If a Firebase Admin private key was previously shared or committed, revoke that key in Google Cloud IAM and create a replacement.
