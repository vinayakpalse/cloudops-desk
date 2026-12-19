# Architecture

React uses hash routes so the built client works from Express without route rewrites. The API owns authorization. An eight-hour HttpOnly strict cookie carries a signed user ID and session version. Logout increments that version for all devices. The API reloads roles from MongoDB. Vite proxies /api during development. JSON mutations and same-origin access avoid credentialed cross-origin requests.

Incidents reference a reporter, optional engineer and service. Their public INC code is separate from MongoDB identity. The client sends __v on edits and deletes. A transaction checks the version and commits changes with an ActivityLog containing a resource label snapshot. Linking an incident increments a service write counter to force a write conflict if deletion races it. This counter is cumulative, never used to count current incidents. Deletion checks the incident collection including resolved records.

Dashboard aggregations group severity, status and manual service health. Affected means Degraded or Outage. Critical includes resolved incidents. Resolution time averages resolvedAt minus createdAt for currently resolved records. Reopening clears resolvedAt and preserves notes. Navigation or refresh reads current data. There is no telemetry collector or push channel.

The system assumes one trusted team. A public deployment should gate registration before exposing internal data. Search uses escaped substring matches and the service and engineer selectors load all choices. Revisit these for large catalogs.
