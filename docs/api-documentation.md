# REST API

Prefix every route with /api. Send application/json, including {} for logout. Keep the session cookie. Success returns a JSON resource, list or dashboard object. Creation returns 201. Deletes and logout return 204. Errors have an error string with 400 invalid input, 401 session, 403 permission, 404 missing, 409 conflict, 429 throttling or 500 server failure.

| Method | Path | Input or result |
|---|---|---|
|GET|/health|Connection state, 503 if offline|
|POST|/register, /login|email and password (10 characters minimum, 72 bytes maximum), add name for registration|
|POST|/logout|Invalidate all sessions|
|GET|/me, /engineers|Own profile or engineer IDs and names|
|GET|/dashboard|status, severity, services and averageMs (null without resolutions)|
|GET|/activity|Latest 12 events or full history with resource ID query parameter|
|GET|/services, /services/:id|Catalog or single record|
|GET|/incidents, /incidents/:id|Page of 10 with items, total and page or single record|
|POST|/services|name, description, category, environment (Production, Staging, Development), status (Operational, Degraded, Outage)|
|POST|/incidents|title, description, service ID, severity (Critical, High, Medium, Low), optional assignee ID or null|
|PATCH|/services/:id, /incidents/:id|Current __v and changed fields. Incidents also accept status and notes|
|DELETE|/services/:id, /incidents/:id|Admin only, current __v in body|

Incident query supports q, severity, status, service, assignee, page starting at 1 and sort (-createdAt, createdAt, title, -updatedAt). Use MongoDB IDs in paths and references.

Open moves to In Progress. In Progress returns to Open or moves to Resolved with nonblank notes. Resolved may reopen to Open. For example, send {"__v":0,"status":"In Progress"} then use the returned version in {"__v":1,"status":"Resolved","notes":"Restored backup and verified reads."}.
