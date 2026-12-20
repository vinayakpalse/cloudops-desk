# CloudOps Desk development log

Codex assisted with the initial implementation, including same-origin cookies, authentication throttling, transactional writes, React components, seed data and the original tests. The [earlier verification report](testing-report.md) records that work, including its HTTP smoke test and dashboard readings.

The four activities below took place during a subsequent **Code0 session in VS Code using the Codex CLI provider**. Test counts are snapshots of the suite as it grew. The final count includes the earlier cases.

## 1. Authentication and session handling

**Problem identified.** A password made entirely of spaces could satisfy the length check. Session validation matched the user ID and version, so a role change without a version increment could give an existing session new permissions. The seed script reused one password hash across four accounts.

**How Code0 assisted.** Code0 traced registration, login and authenticated requests through `server/auth.js` and compared account creation with `server/seed.js`.

**Changes implemented.** Registration and seeding reject whitespace-only passwords. Login still checks the password exactly as entered. Signed sessions now carry a role, and the server validates the claims and matches the role and version against MongoDB. Each new demo account gets its own bcrypt hash. The README explains role changes and when users must sign in again.

**Verification performed.** The API scenario checked rejected registration inputs, the returned Engineer role, password hashing, malformed and expired claims, role changes, logout and repeated seeding. These checks ran as part of the subsequent API and full-suite runs.

**Actual results.** The passing scenario confirmed that registration rejected an Admin role with HTTP 400, a session with an outdated role received HTTP 401 and the four seeded hashes were distinct. No separate authentication-only run is recorded here.

**Lessons learned.** Password creation and login have different compatibility requirements. Checking the role on each request catches a mismatch immediately. Incrementing the session version also prevents an old session from becoming valid if the role later changes back.

## 2. MongoDB relationships and Express API behavior

**Problem identified.** The API enforced resolution rules, but Mongoose document validation accepted inconsistent resolution data. Oversized JSON requests returned HTTP 413 with a misleading database error.

**How Code0 assisted.** Code0 compared the schemas, routes and documented status transitions. It traced the service deletion check and identified why the cumulative `links` counter is incremented inside the transaction.

**Changes implemented.** Resolved documents require a timestamp and nonblank notes. Other statuses reject a resolution timestamp. Express now distinguishes oversized bodies, unsupported encodings, incident code collisions and version conflicts. The existing transition rules and deletion guard were retained.

**Verification performed.** New tests reproduced both the document validation gap and the incorrect 413 message before the fixes. Supertest also checked invalid references, rejected transitions, deletion of a service with a resolved incident, edits to resolved incidents and reopening.

**Actual results.** Both failing tests passed after the fixes. All 3 tests then in the suite passed and the production build succeeded. Editing notes preserved the resolution timestamp. Reopening cleared it and retained the notes. Deleting a referenced service returned HTTP 409.

**Lessons learned.** Document validation protects writes outside the route handler that use Mongoose validation. Service deletion depends on current incident references. The cumulative counter helps coordinate concurrent writes and cannot tell how many incidents currently reference a service.

## 3. React dashboard, incident editor and navigation

**Problem identified.** Short resolutions could display as zero minutes. The editor could silently select the first service and let blank resolution notes reach the API. Failed loads offered limited recovery.

**How Code0 assisted.** Code0 compared the dashboard calculations with the API aggregates, checked the editor against server transitions and reviewed filter submission, narrow layouts and keyboard navigation.

**Changes implemented.** The dashboard displays positive durations under a minute as `<1 min`. The editor requires an explicit service choice and meaningful notes when resolving. Filters trim search terms and omit empty values. The interface adds retry and reset options, loading feedback, focus outlines, table labels and small-screen layout adjustments.

**Verification performed.** React Testing Library tests in jsdom checked status choices, conditional notes validation, filter encoding, incident totals, affected service counts and short or missing resolution averages. The full suite and production build ran again.

**Actual results.** All 6 tests then in the suite passed and Vite built the client. The existing dashboard counting rules matched the API. Live browser layout, keyboard traversal and screen reader behavior were not verified.

**Lessons learned.** A missing average and a short measured duration communicate different things. Component tests can check form behavior and displayed values, while responsive layout and assistive technology still need browser checks.

## 4. Automated regression coverage

**Problem identified.** One long API scenario covered much of the workflow. Some checks asserted only HTTP status, leaving gaps in what was known about persisted changes, rollback and history.

**How Code0 assisted.** Code0 reviewed the existing assertions and added focused cases using Supertest with a temporary MongoDB replica set and React Testing Library with jsdom.

**Changes implemented.** Seven API cases cover failed login, duplicate registration, incident CRUD and history, two invalid starting statuses, transaction rollback and service reassignment. Two frontend cases cover required service selection, correcting a blank title and reopening a resolved incident.

**Verification performed.** The final local checks ran `npm.cmd test`, `npm.cmd run build` and `git diff --check` for the two test files. The Windows npm launcher ran the same project scripts as `npm test` and `npm run build`.

**Actual results.** All 15 tests passed across two files in 10.43 seconds, with 9 backend and 6 frontend tests. Vite built the client in 12.72 seconds. It warned about a 578.19 kB JavaScript chunk and ignored Lucide `use client` directives. The whitespace check passed. No application changes were needed during this activity.

**Lessons learned.** A rejected request can be checked for side effects. After an invalid transition that also attempted reassignment, the test verified the original service, status, notes, revision, activity count and destination counter. Sequential checks do not establish how simultaneous requests behave.
