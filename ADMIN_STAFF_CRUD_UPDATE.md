# Admin Staff Account Management

The Admin dashboard now supports creating, editing and deleting these staff roles:

- HOD
- Principal
- Faculty Coordinator

## Create / edit fields

- All roles: name, email, college
- HOD: course and branch
- Principal: college
- Faculty Coordinator: course and one or more academic assignments

For Faculty Coordinator assignments, enter one assignment per line using:

`Branch | Year | Semester | SectionA,SectionB`

Example:

`ECE | 2nd Year | 1st Semester | A,B`

The API validates college, course, branch, year, semester and sections against `src/data/options.json` via `academicOptions`. Enter the exact values from the academic options file.

## Account actions

- Create provisions a Firebase Authentication email/password account, sets the role and mapping claims, and saves the profile under `users/{uid}`.
- Edit updates the Authentication email/display name and profile, refreshes role/mapping claims, and changes the password only when a new password is entered.
- Delete removes the Firebase Authentication account and the corresponding `users/{uid}` profile. It does not delete student records or uploaded reports.

Only authenticated Admin users can call `/api/admin/staff`. The currently signed-in Admin account cannot be deleted through this screen.

After changing a staff member's role or access mapping, that staff member should sign out and sign back in so Firebase refreshes their ID token claims.

## Verification

The modified TSX and route files passed TypeScript transpilation syntax checks. A full Next.js build was not completed in this environment because dependencies were unavailable / installation timed out. Run `npm install` and `npm run build` locally before deployment.
