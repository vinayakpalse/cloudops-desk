# CloudOps Desk

A shared incident queue and manually updated service catalog for operations teams. Built with React, Vite, Express 5 and MongoDB. One npm install covers both applications.

## Features and demo walkthrough

Engineers triage incidents across services, assign owners and record resolutions. Admins can also delete incidents and unreferenced services. The dashboard summarizes severity, status, service health and average resolution time from MongoDB.

1. Launch the local demo below. Sign in as Maya and open Incidents.
2. Filter by Open and select an incident. Edit it, assign it to Maya and save it as In Progress.
3. Edit again, enter resolution notes and select Resolved. Check the activity history and resolution timestamp.
4. Return to Dashboard to see the updated counts. Open Services and follow View incidents to inspect a single service.

## Architecture and tools

The React client uses Vite, Lucide and Recharts. Express serves its production build and a JSON API. Mongoose transactions commit changes and history together in MongoDB. Authentication uses bcrypt and JWT cookies. Vitest runs Supertest API checks and Testing Library component tests.

## AI Development Experience

Codex assisted with the initial API, React components, seed data and automated tests. A later session used **Code0 in VS Code with the Codex CLI provider** to review authentication, MongoDB and Express behavior, the React frontend and automated test coverage.

The [Code0 development log](docs/code0-development-log.md) records what changed, how each change was checked and what remains unverified. The final local run passed all 15 tests and the production build. The [earlier verification report](docs/testing-report.md) describes the original two-test baseline.

## Local demo

Use Node 24 LTS or newer, npm and an internet connection for the initial MongoDB binary download. In Windows PowerShell use npm.cmd if execution policy blocks npm.ps1.

```sh
npm ci
npm run demo
```

Open http://127.0.0.1:4000 and sign in as admin@desk.test or maya@desk.test with CloudDesk!42. Demo starts a disposable, loopback-only MongoDB replica set. Data disappears when it stops. Never use these credentials in production.

## Persistent development

Copy .env.example to .env (PowerShell Copy-Item .env.example .env or Git Bash cp .env.example .env). Generate a private JWT_SECRET with the command below and paste its output into .env.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Choose a MongoDB replica set because resource writes and history commit together.

- Atlas users can create a database user with readWrite on cloudops, allow their own IP and put the driver connection string with /cloudops and URL-encoded credentials in MONGODB_URI.
- For local MongoDB with mongod and mongosh on PATH, use the following commands in separate terminals with an unused port 27017. Run rs.initiate only once in a fresh database directory.

```sh
mkdir mongo-data
mongod --dbpath mongo-data --replSet rs0 --bind_ip 127.0.0.1
mongosh --eval "rs.initiate()"
```

Set DEMO_PASSWORD for optional development fixtures. Run npm run seed once on a dedicated development database. It adds four accounts, six services and twelve incidents in one transaction. It skips if admin@desk.test exists and never clears data. Existing fixture hashes stay unchanged.

Public registration always creates engineers. New passwords must contain a non-whitespace character, be at least 10 characters long and fit within 72 UTF-8 bytes. Existing passwords are checked exactly as entered.

Only a trusted database operator should promote a verified account. For every promotion or demotion, update the role and increment the session version in one operation. In mongosh, replace the placeholder with the verified account ID and use `Engineer` for a demotion.

```js
db.users.updateOne(
  { _id: ObjectId("<verified account ID>") },
  { $set: { role: "Admin" }, $inc: { version: 1 } }
)
```

Check that exactly one record matched. The version increment keeps older sessions invalid even if the role later changes back. Users must sign in again after a role change and once when upgrading from cookies without a role.

```sh
npm run dev
```

Open the Vite URL. Keep API port 4000 for the development proxy. For a single server run npm run build then npm start. In production set NODE_ENV=production, use HTTPS via a trusted reverse proxy and supply environment variables through the host. No cross-origin browser clients are enabled.

## Review

Run npm test for Vitest, Supertest and Testing Library. See [API](docs/api-documentation.md), [design](docs/architecture.md), [development log](docs/code0-development-log.md) and [verification](docs/testing-report.md). GitHub Actions runs tests and a production build on pushes and pull requests.

For an existing MongoDB binary, optionally create .env.demo with MONGOMS_SYSTEM_BINARY pointing to its executable. This workspace uses .local/mongod.exe. Both paths are ignored by Git. To change the demo port set PORT in .env.demo before starting it.
