# VerityQA API

**Status:** Phases 1–13: all endpoints below are implemented.

## Base URL

```text
http://localhost:3000/api
```

All routes use the versionless `/api` prefix. The Vite client proxies `/api`
during development, so browser code uses relative URLs unless
`VITE_API_BASE_URL` is configured.

## Conventions

- REST JSON requests and responses.
- DTO validation through NestJS `ValidationPipe` with `whitelist` and
  `forbidNonWhitelisted` enabled. Invalid payloads are rejected with HTTP 400.
- CORS accepts only origins listed in `CLIENT_ORIGIN`.
- Every route requires the session cookie or `Authorization: Bearer <token>` unless marked public.
  `JwtAuthGuard` and `RolesGuard` run globally; ADMIN-only routes return 403
  to developers. A developer requesting another user's project gets 404.
- Errors use NestJS's shape: `{ "statusCode", "message", "error" }`.
- IDs are UUIDs; timestamps are ISO-8601 UTC. List endpoints accept `page` and
  `limit` and return `{ items, total, page, limit }`.
- Every answer has an `X-Request-Id`, which is also in the log.
- Limits per address and minute: 600 requests, and 20 for signing in and registering.
  Above them, `429` with `Retry-After` in seconds. An IPv6 network (/64) counts as one address. Without Redis, each copy of the API counts for itself.
- Answers have security headers, such as `Content-Security-Policy` and `X-Content-Type-Options`, and `Cache-Control: private, no-cache`.
- A signed-in `POST` may have an `Idempotency-Key` (16 to 100 letters, digits, `-` or `_`).
  Repeating the request within 24 hours returns the first answer with
  `Idempotency-Replayed: true` and does nothing again. `409`: the first one is still
  running. `422`: the key was used for a different request.
- A request that takes longer than 30 seconds ends with `503`.
- Answers are compressed with Brotli or gzip when the client accepts it.

## Authentication

- Strategy: **JWT access token**, signed with `JWT_SECRET` (HS256 only), expiry `JWT_EXPIRES_IN` (default `1h`).
- Browsers get it in the cookie `verityqa_session` (`HttpOnly`, `SameSite=Strict`, `Path=/api`, `Secure` in production), which scripts cannot read. A change that is sent with the cookie must come from an address in `CLIENT_ORIGIN`, otherwise `403`.
- Other clients, such as Postman, send `Authorization: Bearer <token>` with the `accessToken` of the answer.
- `POST /api/auth/logout` deletes the cookie and ends the session of the token that was sent, so a copy of it gets `401`. Other sessions of the same account stay. Ended sessions are remembered in Redis until the token would have expired; if Redis is down or loses its data, the token lasts until then.
- Public registration always creates `DEVELOPER` role; client-supplied role is ignored.
- Passwords hashed with bcrypt; `passwordHash` is never returned.

## Endpoints

### `GET /api` (public)
Returns service metadata.

### `POST /api/auth/register` (public)
Creates a DEVELOPER user.

Body:
```json
{ "name": "Dev User", "email": "dev@example.com", "password": "Gaslight-221b" }
```
Rules: email normalized/lowercased, unique; name must contain letters; password 10 to 72 characters (72 bytes) with a small and a capital letter, a number and a symbol, without the name or email address, and not a common password. These rules apply to new accounts only; role forced to `DEVELOPER`.
Responses: `400` invalid DTO, and

- with a mail server (`SMTP_HOST`): `202` `{ "registrationId": "uuid", "message": "..." }`, always, whether or not the address has an account. There is no account yet; the address gets a code, or a note that it already has an account. At most 5 messages per address and hour.
- without one: `201` auth response, or `409` duplicate email.

### `POST /api/auth/register/confirm` (public)
Body: `{ "registrationId": "uuid", "code": "123456" }`. The code works once, for 15 minutes and 5 tries.
Responses: `201` auth response; `400` wrong or expired code.

### `GET /api/auth/options` (public)
Response `200`: `{ "googleClientId": string | null }`. `null` if signing in with Google is not set up.

### `POST /api/auth/google` (public)
Body: `{ "credential": "<ID token from Google>", "nonce": string(16-128) }`. The server checks Google's signature, that the token was made for `GOOGLE_CLIENT_ID` within the last 10 minutes, and the nonce.

A new person gets a `DEVELOPER` account without a password. If the address already has an account, it is linked, but only if Google runs the mailbox (Gmail or Google Workspace). If that address was never confirmed, its password and sessions end, because anybody could have signed up with it.
Responses: `200` auth response; `401` token refused or account disabled; `404` not set up; `409` the address has an account that cannot be linked; `503` Google does not answer.

### `POST /api/auth/login` (public)
Body: `{ "email": "dev@example.com", "password": "Gaslight-221b" }`
Responses: `200` auth response; `401` invalid credentials/disabled user.

Auth response:
```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": "1h",
  "user": { "id":"uuid", "name":"...", "email":"...", "role":"DEVELOPER", "status":"ACTIVE", "createdAt":"...", "updatedAt":"..." }
}
```

### `POST /api/auth/logout` (public)
Response `200`: `{ "message": "Logged out" }`

### `GET /api/users/me` (protected)
Returns current authenticated user profile (no `passwordHash`). `401` if missing/invalid/expired token.

### `GET /api/admin/ping` (ADMIN only)
Protected role-check endpoint for verification. `401` missing/invalid token; `403` non-admin; `200` `{ "ok": true, "scope": "admin" }` for ADMIN.

### `GET /api/admin/audit-logs` (ADMIN only)
Returns paginated audit records for successful important changes. `401` missing/invalid token; `403` non-admin.

Query params:
- `actorId?`: UUID
- `action?`: `CREATE` | `UPDATE` | `DELETE`
- `entityType?`: string (e.g. `Project`)
- `from?`: ISO date-time inclusive lower bound
- `to?`: ISO date-time inclusive upper bound
- `page?`: default `1`
- `limit?`: default `20`, max `100`

Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "actorId": "uuid",
      "projectId": "uuid|null",
      "action": "CREATE|UPDATE|DELETE",
      "entityType": "Project",
      "entityId": "uuid",
      "safeMetadata": { "name": "...", "status": "ACTIVE" },
      "createdAt": "...",
      "updatedAt": "...",
      "actor": { "id": "uuid", "name": "...", "email": "..." },
      "project": { "id": "uuid", "name": "..." }
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

`project` is missing or `null` for actions outside a project. `actor` is `null` when the account was deleted.

Security: audit metadata is sanitized; passwords, hashes, JWTs, refresh tokens, API keys, Authorization headers, cookies, and other sensitive credentials are never stored. Failed/unauthorized requests do not create success audit entries.

### `GET /api/admin/users` (ADMIN only)
Query: `search?` (part of the name or email), `role?`, `status?`, `page?=1`, `limit?=20` (max 100). `200` `{ items, total, page, limit }`, the newest first. An item has `id, name, email, role, status, createdAt, projectCount`, never a password hash.

### `PATCH /api/admin/users/:id/status` (ADMIN only)
Body `{ "status": "ACTIVE"|"DISABLED" }`. `200` the account. A disabled user cannot sign in, an open session ends with its next request, and all active runs of the user's projects are cancelled. Projects and results are kept. Audited as `UPDATE` of `User`; setting the same status again changes nothing. `409` for the administrator's own account; `404` if the user does not exist.

### `POST /api/admin/users/disable` (ADMIN only)
Body `{ "role": "ADMIN"|"DEVELOPER"|"ALL" }`. Disables all active accounts with this role, except the administrator's own. `200` `{ "disabled": number }`. Each account is audited and its runs are cancelled, as above.

### `DELETE /api/admin/users/:id` (ADMIN only)
Deletes a disabled account for good, with its projects, runs, results and evidence files. `200` `{ "message": "Account deleted" }`; `409` for an account that is not disabled and for the administrator's own; `404` if it does not exist. Audited as `DELETE` of `User`. What the account did stays in the audit log with `actor: null`.

Roles cannot be changed through the API.

### `GET /api/admin/projects` (ADMIN only)
Like `GET /api/projects`, with each project's `owner` (`id, name, email, status`). `search` also matches the owner. This is all an administrator sees of someone else's project.

### `PATCH /api/admin/projects/:id/status` (ADMIN only)
Body `{ "status": "ACTIVE"|"ARCHIVED" }`. Archives or restores any project. `200` the project; `404` if it does not exist. Setting the same status again changes nothing.

### `GET /api/admin/summary` (ADMIN only)
`users` (`active`, `disabled`), `projects` (`active`, `archived`) and, for each kind of run (`DISCOVERY`, `PLANNING`, `TEST`, `PERFORMANCE`): `total`, `lastWeek`, `active` (waiting or running) and `problemsLastDay` (runs that could not be carried out; failed tests do not count).

### `GET /api/admin/system` (ADMIN only)
`{ checkedAt, database, redis, worker, ai, queues, latency }`. `worker.ready` is `true` when every queue has a worker, and `null` when Redis does not answer. `ai` is the same as `GET /api/ai/status`. `queues` has `name`, `waiting`, `active` and `hasWorker`, and is empty without Redis. `latency` lists `route`, `requests`, `errors` and `p95Ms` for this hour and the one before, the slowest first; `p95Ms` is the upper end of a range, so 95% of the answers came within it. It is `null` without Redis. Addresses and connection details are not included.

## Projects (protected, JWT required)

Ownership: everyone, administrators included, can access only their own projects and what belongs to them. Someone else's project returns `404` to avoid an existence leak. Administrators have `/api/admin/projects`.

### `POST /api/projects`
Body: `{ "name": string(2-160), "description?": string(<=2000), "status?": "ACTIVE"|"ARCHIVED" }`
Response: `201` Project. Creates audit log (`CREATE`, entity `Project`) in same DB transaction.

### `GET /api/projects`
Query: `search?`, `status?=ACTIVE|ARCHIVED`, `page?=1`, `limit?=20` (max 100).
Response: `200` `{ items: Project[], total, page, limit }`, ordered by `createdAt DESC`.

### `GET /api/projects/:id`
`200` Project; `400` invalid UUID; `404` not found/not owned.

### `PATCH /api/projects/:id`
Body: any of `name`, `description` (nullable), `status`.
`200` updated Project; audits `UPDATE` in same transaction. `403` when a developer restores a project that an administrator archived (`archivedByAdmin`).

### `DELETE /api/projects/:id`
Archives the project and keeps its data: sets status `ARCHIVED`, audits `DELETE` with `{archived:true}`. `200` `{ "message": "Project archived" }`.

Archiving cancels all active runs of the project. Until it is restored, starting discovery, AI planning, a test run or a performance run gives `409`. The same applies while the owner's account is disabled. If an administrator archives someone else's project, only an administrator can restore it.

### `DELETE /api/projects/:id/permanent`
Deletes an archived project for good, with its connections, requirements, test cases, runs, results and evidence files. `200` `{ "message": "Project deleted" }`; `409` if it is not archived; `403` for a developer whose project an administrator archived; `404` not found/not owned. Audited as `DELETE` of `Project` with `{name, permanent:true}`. Earlier audit entries are kept without a project.

## Connections and environments (protected, JWT required)

All paths start with `/api/projects/:projectId/connections`. Access follows project ownership: another user's project returns `404`, for administrators too. Every successful change is audited.

A connection is returned with its `environments`. An environment has `hasCredentials` but never the credentials themselves.

### `GET /` and `POST /`
List query: `page?=1`, `limit?=20` (max 100). Response: `200` `{ items, total, page, limit }`.

Create body: `{ "name": string(2-120), "kind": "WEBSITE"|"API"|"BOTH", "allowedHosts": string[1-20], "authorizationConfirmed": true }`. Hosts are exact hostnames: no scheme, port, path or wildcard. `201` Connection; `409` if the project already has that name.

### `GET /:connectionId`, `PATCH /:connectionId`, `DELETE /:connectionId`
Patch any of `name`, `kind`, `allowedHosts`, `status` (`ACTIVE`|`ARCHIVED`). Removing a host that an environment uses returns `409`. Delete archives the connection; its environments cannot change until it is restored with `status: "ACTIVE"`.

### `POST /:connectionId/environments`
Body: `{ "name": string(2-80), "type": "DEVELOPMENT"|"STAGING"|"TESTING"|"PRODUCTION", "baseUrl": string, "configJson?": object }`. `PRODUCTION` environments start `DISABLED`; others start `ENABLED`.

`400` if the URL is malformed, is not http(s), contains credentials, a query or a fragment, is not in the allowed hosts, does not resolve, or points to a local, private or reserved address. `configJson` is for non-secret settings (max 10 KB); keys that look like secrets are rejected. `409` if the connection already has that base URL.

### `PATCH /:connectionId/environments/:environmentId`
Any of the fields above plus `status` (`ENABLED`|`DISABLED`). Enabling a production environment, or changing the base URL of an enabled one, also needs `confirmProduction: true`. Changing the base URL resets ownership verification.

### `POST /:connectionId/environments/:environmentId/verification`
Checks that you control the target, which performance runs require. First serve the environment's `verificationToken`, and nothing else, at `/.well-known/verityqa.txt` on the host of its base URL. `200 { environment, problem }`: `problem` is `null` and `verificationStatus` is `VERIFIED`, or `problem` says why it is `FAILED`. Redirects are not followed. The file has to stay, because every performance run checks it again.

### `DELETE /:connectionId/environments/:environmentId`
Deletes the environment.

### `PUT` and `DELETE /:connectionId/environments/:environmentId/credentials`
Store `{ "username", "password" }` for a test account, encrypted with AES-256-GCM, or remove it. Returns the Environment. `503` if the server has no `CREDENTIALS_ENCRYPTION_KEY`.

## API imports and endpoints (protected, JWT required)

Access follows project ownership, as for connections.

### `POST /api/projects/:projectId/api-imports`
`multipart/form-data` with `connectionId` and `file` (max 5 MB, 1000 endpoints). Accepts Postman Collection v2.x JSON and OpenAPI 3.x JSON or YAML; the type is detected from the content. The file itself is not stored.

Importing only reads the file. It never calls an endpoint, fetches an external `$ref` or runs a Postman script.

`201`:
```json
{
  "connectionId": "uuid", "source": "POSTMAN|OPENAPI", "title": "Shop API",
  "created": 12, "updated": 3, "skippedCount": 1,
  "skipped": [{ "name": "Charge card", "reason": "pay.example.net is not in this connection's allowed hosts" }]
}
```
`skipped` lists at most 50 operations. `400` if the file is damaged, unsupported or has nothing to import; `404` unknown connection; `409` archived connection; `413` file too large. A rejected file changes nothing.

Rules:
- **Repeat imports** match endpoints by connection, method and path, ignoring path-parameter names. A match is updated and keeps its ID. The same kind of file replaces the details. When the kinds differ, the details are combined, the newest file wins, and the endpoint's `source` is `OPENAPI`, so importing a collection never erases OpenAPI schemas. Re-importing the OpenAPI file drops examples that came from Postman. Endpoints missing from the new file are kept.
- **Paths** include the OpenAPI server path or the Postman URL path, minus the base path of a matching environment. `https://api.example.com/v1/users` becomes `/users` when an environment's base URL is `https://api.example.com/v1`.
- **Hosts:** Postman requests to a host outside the connection's allowed hosts are skipped. Local hosts and variables such as `{{baseUrl}}` are accepted, because only the path is used.
- **Methods:** GET, POST, PUT, PATCH and DELETE. Others are skipped.
- **Secrets** in examples are replaced with `[redacted]`, based on field names and recognizable token formats. Request bodies that aren't JSON or form fields are not stored.

### `GET /api/projects/:projectId/api-endpoints`
Query: `connectionId?`, `method?`, `search?` (path or summary), `page?=1`, `limit?=20` (max 100). Returns `{ items, total, page, limit }` ordered by path. Items have `id, projectId, connectionId, method, path, summary, authType, hasScripts, source, createdAt, updatedAt`.

### `GET /api/projects/:projectId/api-endpoints/:endpointId`
One endpoint, with `parametersJson`, `requestSchemaJson` and `responseExamplesJson` as well.

## Website discovery (protected, JWT required)

Access follows project ownership. Runs are carried out by the worker process (`npm run dev:worker`); without it they stay `QUEUED`.

### `POST /api/projects/:projectId/discovery-runs`
Body: `{ "connectionId", "environmentId", "startPaths?": string[0-20], "maxPages?": 1-50, "maxDepth?": 0-3 }`. Start paths begin with `/` and are relative to the environment's base URL.

`202` with the run, which starts as `QUEUED`. `400` for an API-only connection; `404` unknown connection or environment; `409` if the connection is archived, the environment is disabled, or it already has a queued or running run; `503` if the job queue is down.

A run has `id, projectId, connectionId, environmentId, baseUrl, startPaths, status, limitsJson, summaryJson, errorSummary, startedAt, completedAt, createdById, createdAt, updatedAt`. Status is `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED` or `CANCELLED`. When the run ends, `summaryJson` is:
```json
{
  "pages": 12, "endpointsAdded": 4, "endpointsSeen": 6,
  "stoppedBy": null, "blockedHosts": ["cdn.example.net"],
  "skippedLinks": ["https://shop.example.com/logout"]
}
```
`stoppedBy` is `PAGES`, `TIME`, `DATA` or `null`. Add a blocked host to the connection's allowed hosts if pages need it to display.

### `GET /api/projects/:projectId/discovery-runs`
Query: `connectionId?`, `page?=1`, `limit?=20` (max 100). Newest first, as `{ items, total, page, limit }`.

### `GET /api/projects/:projectId/discovery-runs/:runId`
One run. Poll this to follow progress.

### `POST /api/projects/:projectId/discovery-runs/:runId/cancel`
Cancels a queued or running run; `409` if it has ended. Pages already found are kept.

### `GET /api/projects/:projectId/discovered-pages`
Query: `runId?`, `status?`, `search?` (path or title), `page?=1`, `limit?=20` (max 100). Returns `{ items, total, page, limit }`. Items have `id, discoveryRunId, projectId, connectionId, url, path, title, status, httpStatus, detail, depth, pageType, moduleCandidate, createdAt, updatedAt`.

### `GET /api/projects/:projectId/discovered-pages/:pageId`
One page, with `elementsJson` as well: headings, links, buttons, forms, fields and landmarks.

Rules:
- **Scope:** pages on the environment's own origin. Other sites are listed as external links and not opened. `sitemap.xml` is used if there is one.
- **Read-only:** nothing is clicked, typed or submitted. Links that look like actions, such as `/logout` or `/delete`, are skipped and listed. Requests other than GET, HEAD and OPTIONS are recorded but stopped before they leave the browser, as are WebSockets.
- **One page per address:** query values and fragments are ignored, except client-side routes such as `#/cart`. At most 3 pages that differ only by an ID are opened.
- **Page status:** `ACCESSIBLE`; `PROTECTED` (needs a sign-in; discovery does not sign in); `REDIRECTED`; `INACCESSIBLE` (an error, timeout or file). Only accessible pages have a title and elements.
- **Guesses:** `pageType` and `moduleCandidate` come from the page's structure and wording, for the developer to confirm.
- **Observed endpoints:** API calls that pages make to allowed hosts are added to the endpoint list with `source: "OBSERVED"`. Only names, types and status codes are stored. Endpoints that came from a file are not changed. Importing a file later updates observed endpoints.
- **Retries:** a page is retried once. A run is retried once after an unexpected crash, from the start.

## Requirements and scope (protected, JWT required)

Access follows project ownership. A requirement is what the developer wants tested, in their own words, plus the modules and test types in scope.

Modules: `Authentication`, `User Management`, `Profile Management`, `Product Catalog`, `Search`, `Shopping Cart`, `Checkout`, `Payments`, `Orders`, `Admin`, `Support`.

Test types: `FUNCTIONAL`, `API`, `NEGATIVE`, `EDGE_CASE`, `INTEGRATION`, `REGRESSION`, `BROWSER_UI`, `ACCESSIBILITY`, `LOAD`, `STRESS`, `SPIKE`, `SOAK`, `CAPACITY`.

### `GET /api/projects/:projectId/modules`
Every module with the evidence for it: `{ module, basis, pageCount, endpointCount, pages, endpoints }`. `basis` is `DISCOVERED`, or `ASSUMPTION` when no page or endpoint matches. `pages` and `endpoints` hold the first 10 of each.

### `POST /api/projects/:projectId/requirements`
Body: `{ "description": string(10-4000), "modules?": Module[], "testTypes": TestType[1+] }`. `201` with the requirement as a `DRAFT`:
```json
{
  "id": "uuid", "projectId": "uuid", "description": "Test whether users can add products to their cart...",
  "modules": ["Authentication", "Checkout"], "declinedModules": [], "testTypes": ["FUNCTIONAL"],
  "source": "DEVELOPER", "status": "DRAFT", "suggestedModules": ["Shopping Cart"],
  "createdById": "uuid", "approvedAt": null, "approvedById": null,
  "analysis": {
    "modules": [{
      "module": "Shopping Cart", "decision": "SUGGESTED", "reason": "Your text mentions \"cart\".",
      "basis": "DISCOVERED", "pageCount": 1, "endpointCount": 0,
      "pages": [{ "id": "uuid", "path": "/cart", "title": "Your cart" }], "endpoints": []
    }],
    "questions": []
  }
}
```
`decision` is `SELECTED`, `SUGGESTED` or `DECLINED`.

### `GET /api/projects/:projectId/requirements`
Query: `status?`, `search?` (description), `page?=1`, `limit?=20` (max 100). Newest first, as `{ items, total, page, limit }`. Items have no `analysis`. Archived requirements are listed only with `status=ARCHIVED`.

### `GET /api/projects/:projectId/requirements/:requirementId`
One requirement with its `analysis`, compared with the evidence as it is now.

### `PATCH /api/projects/:projectId/requirements/:requirementId`
Any of `description`, `modules`, `declinedModules`, `testTypes`. Accept a suggestion by adding it to `modules`; leave it out by adding it to `declinedModules`. `400` if a module is in both. A change returns an approved requirement to `DRAFT`. `409` if archived.

### `POST /api/projects/:projectId/requirements/:requirementId/approve`
Approves the scope. `409` while a suggested module is undecided, no module is selected, or the requirement is archived.

### `DELETE /api/projects/:projectId/requirements/:requirementId`
Archives the requirement.

Rules:
- **Suggestions** come from a fixed list of words and phrases, not AI. "Add to cart" implies Shopping Cart. Words that appear in almost every requirement, such as "products" or "users", imply nothing on their own.
- **Nothing is added silently.** A suggested module stays out of scope until the developer selects it.
- **Assumptions:** a module with no matching page or endpoint is an `ASSUMPTION` and adds a question. It can still be approved.
- **Evidence** is the newest sighting of each page that could be opened or needs a sign-in, plus every API endpoint, matched by path and then by title or summary. These matches are guesses for the developer to confirm.
- **Audit:** creating, changing, approving and archiving are recorded without the description.

## Test cases (protected, JWT required)

Access follows project ownership. Another user's test case answers `404`, like an unknown ID.

### `POST /api/projects/:projectId/test-cases`
Body: `{ "title": string(3-200), "module": Module, "type": TestType, "requirementId?", "description?", "priority?": "HIGH"|"MEDIUM"|"LOW", "preconditions?": string[], "inputData?", "steps?", "assertions?", "expectedResult?", "targetPageId?", "targetEndpointId?" }`. Performance types are refused. `201` with a `DRAFT`:
```json
{
  "id": "uuid", "projectId": "uuid", "requirementId": null, "planningRunId": null,
  "module": "Shopping Cart", "title": "Adds a product", "description": null, "type": "API", "priority": "MEDIUM",
  "preconditionsJson": [], "inputDataJson": [{ "name": "product", "value": "1" }],
  "stepsJson": [{ "action": "REQUEST", "method": "POST", "path": "/api/cart", "body": "{\"productId\":{{product}}}" }],
  "assertionsJson": [{ "type": "STATUS_IS", "value": "201" }],
  "expectedResult": null, "assumptionsJson": [], "targetPageId": null, "targetEndpointId": null,
  "status": "DRAFT", "generatedBy": "DEVELOPER", "rejectionReason": null,
  "reviewedAt": null, "reviewedById": null, "createdById": "uuid",
  "evidence": [{ "kind": "ENDPOINT", "label": "POST /api/cart" }], "missing": []
}
```
`missing` says what is needed before approval. `assumptionsJson` lists what discovery could not confirm.

| Step `action` | Fields |
| --- | --- |
| `OPEN` | `path` |
| `CLICK`, `CHECK` | `target`: the control's visible name |
| `FILL`, `SELECT` | `target`, `value` |
| `REQUEST` | `method`, `path`, `body?` (JSON as text) |

| Assertion `type` | For | Fields |
| --- | --- | --- |
| `URL_CONTAINS`, `TITLE_CONTAINS`, `TEXT_VISIBLE`, `TEXT_NOT_VISIBLE` | browser | `value` |
| `ACCESSIBLE` | browser | none |
| `STATUS_IS` | API | `value`, such as `200` or `4xx` |
| `BODY_HAS` | API | `target`, such as `items.0.name` |
| `BODY_EQUALS` | API | `target`, `value` |
| `RESPONDS_WITHIN_MS` | API | `value` |

A test uses browser steps or requests, not both, and a browser test starts with `OPEN`. API assertions apply to the last response, with at most one `STATUS_IS`. Paths begin with a single `/`, so a test cannot leave the tested site. `{{name}}` inserts an input value; `{{account.username}}` and `{{account.password}}` insert the environment's test account when the test runs.

### `GET /api/projects/:projectId/test-cases`
Query: `status?`, `type?`, `module?`, `generatedBy?` (`AI`, `TEMPLATE`, `DEVELOPER`), `requirementId?`, `search?` (title or description), `page?=1`, `limit?=20` (max 100). Archived cases are listed only with `status=ARCHIVED`.

### `GET /api/test-cases/:id`
One test case with `evidence` and `missing`.

### `PATCH /api/test-cases/:id`
Any field of the create body except `requirementId`. Returns the case to `DRAFT`, so it must be reviewed again.

### `POST /api/test-cases/:id/approve`
`409` without at least one step and one assertion, or if its requirement is not approved or does not cover the module. Only approved cases can be run.

### `POST /api/test-cases/:id/reject`
Body: `{ "reason?": string(0-500) }`.

### `DELETE /api/test-cases/:id`
Archives the case, which is final. Creating, changing, reviewing and archiving are audited without the steps or data.

## Drafting test cases (protected, JWT required)

Both ways need an approved requirement (`409` otherwise) and at least one discovered page or imported endpoint for its modules. Drafts that repeat a test the project already has, even a rejected one, are left out.

### `GET /api/ai/status`
`{ "ready": boolean, "model": string, "problem": string | null }`. With `AI_ON_WORKER=true` this is what a worker reported within the last 40 seconds.

### `POST /api/projects/:projectId/requirements/:requirementId/template-test-cases`
Makes up to 30 basic drafts from fixed rules. Works without AI. `201 { "created": [{ "id", "title" }], "duplicates": 0 }`.

### `POST /api/projects/:projectId/requirements/:requirementId/planning-runs`
Queues a run in which the local AI model drafts up to 10 cases. `202` with the run; `409` if one is already active; `503` if Ollama, its model or the job queue is unavailable.

A run has `id, projectId, requirementId, status, configJson, summaryJson, errorSummary, startedAt, completedAt, createdById`. Status is `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED` or `CANCELLED`. `configJson` records the model, prompt version and limits. `summaryJson` is `{ created, rejected: [{ title, reason }], skipped: [{ module, reason }], questions }`.

### `GET /api/projects/:projectId/planning-runs`, `GET .../planning-runs/:runId`
Query for the list: `requirementId?`, `page?=1`, `limit?=20` (max 100).

### `POST /api/projects/:projectId/planning-runs/:runId/cancel`
Stops the model. Drafts already saved are kept. `409` if the run has ended.

The model only sees the requirement's text and the names and types found for its approved modules. Example values are never sent, and secrets and email addresses are removed. Its answer is untrusted: unknown evidence, pages, endpoints or actions are rejected and listed in `rejected`.

## Test runs (protected, JWT required)

### `POST /api/projects/:projectId/test-runs`
Queues approved test cases to run against one environment.

```json
{
  "connectionId": "uuid",
  "environmentId": "uuid",
  "testCaseIds?": ["uuid"],
  "modules?": ["Shopping Cart"],
  "types?": ["FUNCTIONAL"],
  "confirmProduction?": true
}
```

Choose tests one by one with `testCaseIds`, or by `modules` and `types`. Without any of them, all approved tests run. `202` with the run and `leftOut: [{ title, reason }]`, the approved tests that match but cannot run on this connection. `testCaseIds` never leaves tests out: one that cannot run gives `409`.

- `400`: more than 50 tests, or a production environment without `confirmProduction: true`. Every production run needs it.
- `409`: no approved test matches, the environment is disabled, or a run is already active for it.
- `503`: the job queue is not available.

A run has `id, projectId, connectionId, environmentId, baseUrl, status, scopeJson, configJson, totalTests, summaryJson, errorSummary, startedAt, completedAt, createdById`.

| Run status | Meaning |
| --- | --- |
| `QUEUED`, `PREPARING`, `RUNNING` | Active. |
| `PASSED` | Every test passed. |
| `PARTIAL` | Some tests passed and others did not. |
| `FAILED` | At least one test failed and none passed. |
| `CANCELLED` | Stopped by the developer. |
| `ERROR` | The run stopped for a technical reason, or no test could be completed. |

### `GET /api/projects/:projectId/test-runs`
Newest first. Query: `status?`, `page?=1`, `limit?=20` (max 100).

### `GET /api/test-runs/:id`
One run. `summaryJson` counts `passed`, `failed`, `blocked`, `skipped` and `inconclusive` once the run has ended.

### `GET /api/test-runs/:id/results`
An array with every test of the run, in order. `status` is `null` until the test has ended.

| Result status | Meaning |
| --- | --- |
| `PASSED` | Every check held. |
| `FAILED` | A check was wrong. |
| `BLOCKED` | The test could not start: its first step failed, or a value such as the test account is missing. |
| `INCONCLUSIVE` | The test started but could not finish. |
| `SKIPPED` | The run ended before this test. |

`snapshotJson` is the test as it was approved, so later edits do not change old results. `metricsJson` has `steps: [{ ok, durationMs, detail }]` and `checks: [{ ok, detail }]` in the same order. `evidence` lists `{ id, kind, contentType, sizeBytes, sha256, createdAt }`, where `kind` is `SCREENSHOT`, `TRACE` or `LOG`. `attempts` above 1 means a retry after a technical problem; a failed check is never retried.

### `POST /api/test-runs/:id/cancel`
Stops the current test and skips the rest. Results so far are kept. `409` if the run has ended.

### `POST /api/test-results/:id/analysis`
Asks the local AI model what may be behind a `FAILED` or `INCONCLUSIVE` result. `202`; `409` for other results or while one is waiting. Read the answer from `aiAnalysisJson`: `status` (`QUEUED`, `COMPLETED`, `FAILED`), `model`, `observed`, `possibleCauses`, `severity`, `nextSteps`, `error`. It is an opinion and never changes the result.

### `GET /api/evidence/:id`
Downloads one evidence file. `404` once it was deleted, 30 days after the test. Open a trace with `npx playwright show-trace trace.zip`.

How tests behave:

- A test can take 60 seconds and a run 15 minutes. One run is carried out at a time.
- Every browser test starts with a fresh profile. Only the connection's allowed hosts can be reached.
- Redirects are not followed in API tests, so they can be checked. Cookies last for the test. If a request that uses the test account returns a token (such as `accessToken`), the requests after it send it as a bearer token.
- Passwords, tokens and cookies are removed from logs, traces and results. A trace starts only after the test account was typed, and no picture is kept if a page shows the password.

## Performance runs (protected, JWT required)

### `POST /api/projects/:projectId/performance-runs`
Queues a k6 run against one verified environment.

```json
{
  "connectionId": "uuid",
  "environmentId": "uuid",
  "type": "CAPACITY",
  "virtualUsers": 50,
  "durationSeconds": 200,
  "rampUpSeconds?": 20,
  "requestsPerSecond?": 50,
  "thinkTimeMs?": 1000,
  "requestsPerUser?": 20,
  "thresholds?": { "p95Ms": 1000, "maxErrorPercent": 1 },
  "requests": [{ "endpointId": "uuid", "url": "/orders/7?page=2", "body?": "{}" }],
  "signIn?": { "endpointId": "uuid", "url": "/login", "body": "{\"email\":\"{{account.username}}\",\"password\":\"{{account.password}}\"}" },
  "confirmProduction?": true
}
```

| Type | Load |
| --- | --- |
| `LOAD` | Rises to all users and stays there. |
| `SOAK` | The same, for longer. |
| `STRESS` | Rises in 4 large steps. |
| `SPIKE` | Jumps from a tenth of the users to all of them, and back. |
| `CAPACITY` | Rises in up to 10 steps and ends after the first one that misses the pass mark. |

The duration is divided among the steps, which take at least 10 seconds each, so a short run has fewer. Every user sends `requests` in order, again and again, and waits `thinkTimeMs` after each answer. `signIn` is sent once; the token or cookies it returns go with every request. `requestsPerUser` is for `LOAD` and `SOAK`.

- `202` with the run.
- `400`: more than 50 users, 50 requests per second, 5 minutes with ramp-up (15 for `SOAK`) or 10 requests; a URL that does not belong to its endpoint; a secret in a URL or body; a private address; or a production environment without `confirmProduction: true`.
- `409`: the environment is not verified or is disabled, `signIn` is used without a stored test account, or a run is already active for it.
- `503`: the job queue is not available.

A run has `id, projectId, connectionId, environmentId, baseUrl, type, status, configJson, bestStep, errorSummary, startedAt, completedAt, createdById`.

| Status | Meaning |
| --- | --- |
| `QUEUED`, `RUNNING` | Active. |
| `PASSED` | Every step met the pass mark. |
| `FAILED` | At least one step missed it. |
| `CANCELLED` | Stopped by the developer. |
| `ERROR` | The test could not be carried out, so nothing is known about the application. |

### `GET /api/projects/:projectId/performance-runs`
Newest first. Query: `status?`, `page?=1`, `limit?=20` (max 100).

### `GET /api/performance-runs/:id`
One run.

### `GET /api/performance-runs/:id/results`
`{ status, resultsJson, aiAnalysisJson, evidence }`. `resultsJson` is `null` at first and then updated every few seconds while the run is active.

- `totals`, and for every step and endpoint: `requests`, `failed`, `timeouts`, `errorPercent`, `requestsPerSecond`, `averageMs`, `p50Ms`, `p90Ms`, `p95Ms`, `p99Ms`, `maxMs`. `totals` also has `receivedBytes`.
- `steps`: adds `users`, `fromSecond`, `toSecond` and `passed`. Ramps are not part of any step.
- `endpoints`: adds `method`, `path`, and `steps` in the same order.
- `timeline`: `{ second, users, requests, failed, p95Ms }` per second, or per 3 seconds in long runs.
- `bestStep`: the highest load before the pass mark was first missed. `degradedAtUsers` and `firstDegraded` say where and at which endpoint that happened.
- `stoppedEarly`: why the run ended before its planned time, or `null`.
- `generator`: the k6 version and the CPUs and memory it could use.

A request fails if its status is not 2xx or 3xx, or if there is no answer within 10 seconds. A run also ends when more than half of the requests failed for 10 seconds. `evidence` has k6's own output, compressed, for 30 days; download it from `GET /api/evidence/:id`.

Results describe one test under its conditions. They are not a promise about production. Over plain HTTP, every request opens a new connection to the target, which adds one round trip to its time.

### `POST /api/performance-runs/:id/cancel`
Stops k6 within about a second. `409` if the run has ended.

### `POST /api/performance-runs/:id/analysis`
Asks the local AI model about a `PASSED` or `FAILED` run. Works like the analysis of a test result.

## Reports

Reports count stored results and change nothing. Other users' projects and runs give `404`; `environmentId` is optional and defaults to the environment that was tested last.

### `GET /api/projects/:projectId/reports/summary?environmentId=`
The current state of the project in one environment.

- `environments`: those with runs, the last tested first. `environment`: the chosen one, or `null` before the first run.
- `tests`: `{ approved, passed, failed, blocked, inconclusive, notRun }`. Each approved test counts once, by its newest result that was not skipped. Results from before the latest approval do not count, because the test may have been changed. `approved` is the sum of the others.
- `modules`: the same counts per module.
- `problems`: the tests whose newest result is not a pass, with `errorSummary` and `testRunId`.
- `endpoints`: for every endpoint with results: `method`, `path`, `passed`, `failed`, `unclear` (blocked or inconclusive) and `performance` from its newest measurement in the last 20 performance runs. An API test counts for its target endpoint, or else for the endpoint of its last request. `totalEndpoints` is the size of the inventory.
- `performance`: the newest performance run that passed or failed, or `null`.

`404` if the environment has no runs in this project.

### `GET /api/projects/:projectId/reports/history?environmentId=&limit=20`
The newest ended runs of each kind (`limit` at most 50): `testRuns` with their counts, `performanceRuns` that passed or failed with `totals` and `bestStep`, and `frequentFailures`: up to 10 tests that failed in those runs, with the number of runs that gave a verdict.

### `GET /api/projects/:projectId/reports/test-run-comparison?from=&to=`
`{ from, to, tests }`. Each test has `title`, `module`, `from`, `to`, both durations, `edited` (the test itself was changed between the runs) and `change`:

| Change | Meaning |
| --- | --- |
| `BROKEN` | Passed before, fails now. |
| `FIXED` | Failed before, passes now. |
| `UNCLEAR` | The result differs, but one of the two was blocked, skipped or inconclusive. |
| `ADDED`, `REMOVED` | Only in the second or first run. |
| `SAME` | The same result. |

`400` if a run has not ended.

### `GET /api/projects/:projectId/reports/performance-comparison?from=&to=`
`{ from, to, sameLoad, endpoints }` with `p95Ms` and `errorPercent` per endpoint for both runs. Times are only comparable when `sameLoad` is `true`. `400` unless both runs passed or failed.

### CSV files

| Route | Rows |
| --- | --- |
| `GET /api/projects/:projectId/reports/tests.csv?environmentId=` | Every approved test with its newest result. |
| `GET /api/test-runs/:id/results.csv` | The results of one run. |
| `GET /api/performance-runs/:id/results.csv` | Totals, steps and endpoints of one run. |

Text that a spreadsheet would run as a formula gets a `'` in front. PDF files come from the browser's print dialog on the report pages.

### `GET /api/reports/overview`
For the dashboard: the user's 6 most recently tested active projects with their test counts over all environments, and the 8 newest runs.

## Health

### `GET /api/health/db` (public)
DB readiness. `200 { "status": "ok", "database": { "ready": true } }`; `503 { "status": "error", "database": { "ready": false } }`. Connection details are logged on the server, never returned.

