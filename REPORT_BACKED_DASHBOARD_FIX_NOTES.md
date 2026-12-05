# TalentFarm report-backed dashboard fix

## Root cause found
The Admin Excel importer writes uploaded report rows to `reports/{reportType}`.
However, the Principal, HOD, Faculty Coordinator, Admin and Management dashboard summary paths were still reading the older `students/{mappingKey}` / `students` tree. Uploading reports therefore updated analytics and report views, but did not populate those legacy student paths. The result was a non-zero report count with `Assigned Students` or `Students` equal to zero.

## Changes in this package
- Added `src/lib/report-students.ts` to build one deduplicated student directory from all uploaded report types, using Email first and Roll No only when Email is missing. Admin overrides and hidden-directory entries are respected; original uploaded report rows are not changed.
- Updated `/api/admin/unique-students` to also return the authenticated user's scoped profile metadata.
- Updated HOD and Faculty Coordinator pages to load their assigned directory through that role-checked API instead of reading old `students/{mappingKey}` paths from the browser.
- Updated Principal API to derive its college-scoped student count from uploaded reports.
- Updated Management API to derive its all-college student count from uploaded reports.
- Updated Admin's student summary/table data load to use the same report-backed directory.
- Existing report API still enforces role scope: Principal by college; HOD by college and branch; Faculty Coordinator by college and saved branch/year/semester/sections assignments. Reports without a Branch column remain unavailable to branch-scoped roles because branch access cannot be verified.

## Firebase data
No existing Firebase records are deleted or migrated by these code changes. Uploaded source reports remain under `reports/{reportType}`. The new directory is computed at read time. Admin-managed overrides and hidden records remain under `uniqueStudentDirectory`.

## Verification limitation
The source and data-flow changes were inspected. `npm run build` could not be completed in this environment because dependency installation (`npm ci`) timed out and the local `next` executable was unavailable. Run `npm ci` and `npm run build` locally before deployment. The actual live Firebase data and deployed custom claims cannot be tested without the project's configured Firebase credentials and database.
