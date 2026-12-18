# VerityQA API

**Status:** Phases 1–3: authentication, users, projects, audit and health endpoints below are implemented. Later modules are listed under "Not implemented".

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
- Every route requires `Authorization: Bearer <token>` unless marked public.
  `JwtAuthGuard` and `RolesGuard` run globally; ADMIN-only routes return 403
  to developers. A developer requesting another user's project gets 404.
- Errors use NestJS's shape: `{ "statusCode", "message", "error" }`.
- IDs are UUIDs; timestamps are ISO-8601 UTC. List endpoints accept `page` and
  `limit` and return `{ items, total, page, limit }`.

## Authentication

- Strategy: **stateless JWT access token** (`Bearer`), signed with `JWT_SECRET`, expiry `JWT_EXPIRES_IN` (default `1h`).
- Protected routes require `Authorization: Bearer <token>`.
- `POST /api/auth/logout` is stateless: it returns a success message instructing the client to discard the token. **JWTs are not revoked server-side until expiration** in this phase (no revocation/blacklist store yet).
- Public registration always creates `DEVELOPER` role; client-supplied role is ignored.
- Passwords hashed with bcrypt; `passwordHash` is never returned.

## Endpoints

### `GET /api` (public)
Returns service metadata.

### `POST /api/auth/register` (public)
Creates a DEVELOPER user.

Body:
```json
{ "name": "Dev User", "email": "dev@example.com", "password": "Password123!" }
```
Rules: email normalized/lowercased, unique; password min 8 with letter+number; role forced to `DEVELOPER`.
Responses: `201` auth response; `400` invalid DTO; `409` duplicate email.

### `POST /api/auth/login` (public)
Body: `{ "email": "dev@example.com", "password": "Password123!" }`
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

### `POST /api/auth/logout` (public, stateless)
Response `200`: `{ "message": "Logged out. Client must discard the access token. Stateless JWTs are not revoked server-side until expiration." }`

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
      "updatedAt": "..."
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

Security: audit metadata is sanitized; passwords, hashes, JWTs, refresh tokens, API keys, Authorization headers, cookies, and other sensitive credentials are never stored. Failed/unauthorized requests do not create success audit entries.

## Projects (protected, JWT required)

Ownership: DEVELOPER can access only own projects (cross-user access returns `404` to avoid existence leak). ADMIN can access projects across users.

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
`200` updated Project; audits `UPDATE` in same transaction.

### `DELETE /api/projects/:id`
Archive semantics (no hard delete): sets status `ARCHIVED`, audits `DELETE` with `{archived:true}`. `200` `{ "message": "Project archived" }`.

### `GET /api/health/db` (public)
DB readiness. `200 { "status": "ok", "database": { "ready": true } }`; `503 { "status": "error", "database": { "ready": false } }`. Connection details are logged on the server, never returned.

## Not implemented

Connections, API imports, discovery, requirements, AI planning, test cases, test runs, reports, and the admin audit review UI are not implemented yet. Centralized backend audit logging and `GET /api/admin/audit-logs` are implemented. No placeholder business endpoints exposed.
