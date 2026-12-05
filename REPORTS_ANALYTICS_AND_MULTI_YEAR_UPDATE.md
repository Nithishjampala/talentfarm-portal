# Reports Analytics and Multi-Year Coordinator Update

## Changes
- Added `src/components/ReportsAnalyticsPanel.tsx`.
- Integrated Reports & Analytics into the HOD and Principal dashboards.
- Analytics load the four report types from `/api/reports/data` using the signed-in Firebase ID token.
- Added year and branch filters to analytics.
- Added summary metrics and graphs for attendance, quiz scores, problem-submission statuses, and live-feedback ratings.
- Updated Faculty Coordinator registration so multiple years can be selected in one assignment. The form expands the selected years into the existing one-year-per-assignment API format; selected sections are preserved for each year.
- Added responsive chart styling to `src/app/globals.css`.

## Data and access notes
- Charts use uploaded report rows returned by the existing authenticated API; no sample/demo values are used.
- The API enforces the user's role and college/branch/assignment scope.
- The Problem Statement Submissions template does not contain a Branch column. The existing API therefore denies that report to HOD users because branch access cannot be verified. Principal users can view it within their college. This is displayed as a report warning rather than bypassing access control.
- A graph with no valid numeric values displays an empty-data message instead of inventing values.

## Run locally
1. Copy your own `.env.local` into the project root (do not commit it).
2. Run `npm ci`.
3. Run `npm run build`.
4. Run `npm run dev`.

Build verification note: dependencies could not be installed in this environment, so this archive has not been validated with a fresh `next build`. Run the build locally before deploying.
