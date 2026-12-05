# TalentFarm dashboard layout update

This package is based on the supplied TalentFarm_All_Dashboards_Student_Information.zip.

Layout updates:
- Admin: Student Information panel followed by Reports panel at the bottom.
- Management: added a welcome section after the dashboard header; Student Information and Reports panels are at the bottom.
- Principal, HOD, Faculty Coordinator: moved Student Information and Reports panels to the bottom, with Reports last.
- Admin retains its existing staff and student management areas.

Run:
1. Copy your private `.env.local` into the project root (do not commit it).
2. `npm install`
3. `npm run dev`

Important:
- Firebase credentials and database rules are not included.
- No live Firebase data was changed.
- Build and live role-based access have not been verified in this environment.
- Review the existing dashboard student tables and API role filters before deployment; this update changes layout placement, not the underlying authorization/data-fetching logic.
