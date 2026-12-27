# VerityQA Architecture

**Status:** Phases 0–13 implemented. This document describes what exists now and
the fixed boundaries for later phases. It does not add requirements beyond
`docs/PROJECT_SPEC.md` and `docs/IMPLEMENTATION_PLAN.md`.

## Current system

```text
Browser
  |
  | React + TypeScript + React Router
  | Vite dev server :5173
  |
  | /api proxy (development)
  v
NestJS API :3000
  | global prefix /api
  | ConfigModule, CORS allowlist, ValidationPipe
  |
  | global JwtAuthGuard + RolesGuard (@Public, @Roles)
  |
  +--> AuthModule      /api/auth/*, /api/users/me
  +--> ProjectsModule  /api/projects (owner-scoped CRUD, archive, delete)
  +--> ConnectionsModule  /api/projects/:id/connections (targets, environments)
  |      +--> TargetSafetyModule  SSRF gate: URL, allowlist and DNS checks
  +--> ApiImportsModule  /api/projects/:id/api-imports, /api-endpoints
  |                      (Postman and OpenAPI parsers; metadata only)
  +--> DiscoveryModule  /api/projects/:id/discovery-runs, /discovered-pages
  |                      (queues runs and reads results; never crawls)
  +--> RequirementsModule  /api/projects/:id/requirements, /modules
  |                      (fixed scope rules compared with discovered evidence)
  +--> TestCasesModule, AiPlanningModule, TestRunsModule, PerformanceModule
  |                      (store choices, queue jobs and read results)
  +--> AuditModule     transactional audit records
  +--> AdminModule     /api/admin/* (ADMIN only)
  +--> HealthModule    /api/health/db
  |
  | TypeORM DataSource (DatabaseModule)
  v
PostgreSQL :5432  (schema owned by migrations; synchronize=false)
  ^
  |                      Redis :6379 (BullMQ; holds only run IDs)
  |                        ^ added by the API, taken by the worker
Worker process (src/jobs/worker.ts, no HTTP server)
  +--> DiscoveryWorkerModule: one crawl at a time
  |      Crawlee + headless Chromium --> GuardedProxy --> target site
  +--> TestRunsWorkerModule: one test run at a time
  |      Playwright or plain requests --> GuardedProxy --> target
  +--> PerformanceWorkerModule: one load test at a time
  |      k6 (separate process) --> GuardedProxy --> verified target
  +--> AiPlanningWorkerModule, AiAnalysisWorkerModule
         Ollama :11434 (local, optional)
```

Ollama is not started by the application, and nothing depends on it at startup.

### AI planning

1. The API checks the requirement's approval, the evidence and Ollama, then stores
   a `PlanningRun` and queues its ID.
2. The worker asks the model about one module at a time. `evidence-bundle.ts`
   decides what the model may see: names and types, with secrets and email
   addresses removed.
3. A JSON schema limits the answer to real pages, controls and methods, because a
   small model chooses from a list far better than it copies. `draft-checks.ts` then
   checks it again and never trusts it: known evidence, allowed actions, discovered
   paths only.
4. Drafts that pass are saved as `DRAFT`. Only a developer can approve them.

`plan-rules.ts` defines what any test may do. The same rules apply to people,
templates and the model. Templates need neither Ollama, Redis nor the worker.

### Test runs

1. The API checks the choice, then stores a `TestRun` with one `TestResult` per
   test. Each result holds a snapshot of the approved test.
2. The worker re-checks the target and decrypts the test account in memory.
3. `TestRunner` carries out one test at a time. `BrowserDriver` uses Playwright,
   `ApiDriver` sends plain requests, and `accessibility.ts` runs axe-core. Both
   drivers know a fixed list of actions and reach the network only through
   `GuardedProxy`.
4. `Redactor` cleans everything before it is stored. `ArtifactStore` writes
   evidence to `ARTIFACTS_DIR` or a private bucket, and only the API reads it, after an ownership check.
   `ArtifactCleaner` deletes evidence after 30 days.
5. If the worker stops, the next one continues after the last finished test.

### Performance runs

1. `OwnershipCheck` reads the environment's token from the target. Only then can
   a `PerformanceRun` be stored and queued. The caps are in `performance-limits.ts`.
2. The worker checks the target and the token again, then `K6Runner` starts k6 as a
   separate process with limited CPU and memory and none of the worker's settings.
3. `load-script.ts` is the only script k6 ever runs. Nothing is inserted into it: it
   reads the run's settings as data, and the test account from its environment.
4. k6 reaches the network only through `GuardedProxy` and follows no redirects.
5. `LoadRecorder` turns k6's output into results while it runs. It ends a capacity
   test after the first missed step, and any test when the application collapses.
6. A load test is never retried or continued by itself.

`AiAnalysisModule` asks the model about a test result or a performance run only when
a developer wants it. The answer is an opinion and never changes a result.

### Discovery

1. The API stores a `DiscoveryRun` and adds its ID to the queue. PostgreSQL
   keeps all state, so losing Redis loses no results.
2. The worker re-checks the target, then opens pages in a fresh browser context
   each.
3. All browser traffic goes through `GuardedProxy`, a proxy inside the worker. It
   applies the SSRF checks to every connection and connects to the address it
   checked, so redirects and DNS changes cannot bypass them. The browser cannot
   resolve names itself.
4. The worker checks every second whether the run was cancelled.

### Stopping a project

`ProjectWork` lets discovery, planning, test runs and performance runs register how
their active runs are cancelled. Archiving a project or disabling its owner calls all
of them in the same transaction. Every start first takes a shared lock on the project
with `ProjectsService.lockActive`, so no run can slip in while it is being archived.

## Fixed technology decisions

| Area | Decision |
| --- | --- |
| Client | React, React Router, Context API, reusable components |
| Server | NestJS modules, controllers, services, DTOs, guards |
| Database | PostgreSQL with TypeORM; migrations are the schema source of truth |
| Authentication | JWT access tokens and bcrypt (Phase 2) |
| Roles | `ADMIN` and `DEVELOPER` enforced by backend guards |
| Discovery | Crawlee + Playwright, same-origin and read-only |
| API execution | A controlled HTTP runner; Newman for Postman collections is not built yet (spec §20 item 38) |
| Performance testing | k6 as a separate process of the worker; one fixed script; verified targets only |
| Jobs | BullMQ with Redis |
| AI | Local Ollama serving `qwen3.5:4b` |
| Delivery | Jest/Supertest, Postman, GitHub Actions, Docker Compose |
| Gateway | Caddy: load balancer, HTTPS and the built client |
| Tracing | OpenTelemetry, off unless a collector is configured |

Prisma, paid model APIs, paid browser grids and other framework substitutions
are not permitted.

## Repository boundaries

- `client/**` owns routing, layouts, reusable UI, context, API access and
  feature screens. It never becomes the authorization boundary.
- `server/src/**` owns HTTP validation, authorization, business logic and data
  access. Controllers stay thin; services hold business logic.
- `server/src/database/**` and feature `entities/` own TypeORM entities,
  migrations and seeds. Schema changes use migrations, never `synchronize=true`.
  Current core entities: `User`, `Project` (UUID PK, timestamptz, enums, FK/indexes).
- `server/src/jobs/**` owns the Redis connection, queue definitions and worker
  entry point. Feature modules own their processors, which load only in the worker.
- `local-agent/**` is reserved for a later localhost runner and is not
  implemented in this phase.
- `docs/**`, `postman/**` and root files are shared coordination surfaces.

Frontend and backend remain independent npm packages with their own lockfiles.

## Foundation decisions

- **NestJS 11** is used for the foundation. It provides the required
  module/controller/service architecture with Jest and Supertest. The generated
  NestJS 12 scaffold was not kept because it introduced hosted telemetry and a
  different default test/runtime toolchain that is unnecessary for this
  project.
- `@nestjs/config` uses the CommonJS-compatible 4.x line so Jest and Supertest
  can load `AppModule` without the ESM-only package behavior of 12.x, while
  remaining compatible with NestJS 11.
- All API routes use the versionless `/api` prefix. The current root route
  returns only service metadata and is not a business feature.
- Configuration loads from the environment through `ConfigModule`. The server
  reads `server/.env` and then the root `.env`. Vite does not read the root `.env`:
  its `NODE_ENV=development` would make production builds contain React's
  development version.
- `ValidationPipe` uses whitelist and non-whitelisted rejection settings so
  DTOs fail closed.
- CORS allows only origins in `CLIENT_ORIGIN`, defaulting to the Vite
  development origin.
- The client uses a development proxy for `/api`. A deployment can set
  `VITE_API_BASE_URL` to an absolute API URL.
- PostgreSQL is configured via `DATABASE_*` env vars (legacy `DB_*`/`POSTGRES_*` aliases supported). TypeORM uses `forRootAsync` + ConfigService, `synchronize=false`, migration CLI/DataSource, and DB readiness check (`GET /api/health/db`). App startup is tolerant of DB unavailability; DB-dependent features report not ready.
- Redis is a local Docker Compose service, reachable only from this computer.
  Ollama is configured by env vars and not required for application startup.

- **Reports are calculated on request** from the stored runs and results, so
  they cannot disagree with them. There are no report tables, and the module is
  read-only. The number of rows is small enough (50 tests per run) that nothing
  needs to be prepared in advance.

- **The demo target is an exception outside the product.** `server/demo` replaces
  name lookup and connections for `demo-shop.test` only, through dependency
  injection. The API and worker have no switch that allows local targets.
- **SQL logs never contain values.** `DATABASE_LOGGING` prints statements with
  placeholders, because their values include password hashes.
- **No known vulnerable packages.** `npm audit` reports none. The `overrides` in
  `server/package.json` give packages of Crawlee, TypeORM, Jest and `postman-collection`
  newer versions than they ask for; try to remove them when updating these.
  `server/stubs/faker` replaces the random data generator of `postman-collection`, whose
  version could run injected code. The import never uses it. Some packages are ES
  modules only, so Node 24.9 is needed, and Jest runs with `--experimental-vm-modules`.

## Running it for real

```text
Browser --> Caddy (static client, load balancer) --> API copy 1..n --> PostgreSQL
                                                          |
                                                          +--> Redis <-- worker copy 1..n
backup container --> backups/ (daily, and before each deployment)
```

- **The API keeps no state.** The session is in the token; limits, repeated-request
  answers, response times and the short cache are in Redis, runs in PostgreSQL and
  evidence in the shared folder. A copy can be stopped at any moment, and Caddy sends the
  request to another one.
- **Redis is a helper for requests, not a condition.** If it does not answer, the limits,
  the cache and the repeated-request check are skipped, and the API goes on.
  Only starting jobs needs it.
- **What is cached:** the dashboard numbers, for 10 seconds and per user. Everything else
  is read fresh, because each request needs 1 to 6 short statements.
- **Time limits:** 5 s to connect to PostgreSQL, 15 s for a statement, 30 s for a request.
- **Circuit breaker:** after three failures in a row, Ollama is left alone for 10 seconds,
  and its users get an answer at once instead of waiting.
- **Rollback:** `scripts/deploy.mjs` keeps the last healthy version and starts it again
  when the new one does not become healthy.
- **Logs** are JSON in production: one line per request with its ID, route, status, time and
  user ID, without query strings, bodies or addresses.

### The free online version

```text
Browser --> Website (Vercel) --/api--> API (Vercel) --> PostgreSQL (Neon)
                                        |      |
                                        |      +--> evidence bucket (Backblaze B2) <--+
                                        +--> Valkey (Aiven) <-- worker, k6, Ollama ---+
                                                                (a team member's computer)
```

- **The worker connects out** to the queue, the database and the bucket. Nothing on the
  team's computers is reachable from the internet, Ollama included.
- **Everything between computers is encrypted,** and the certificates are checked.
- **The website passes `/api` on,** so the browser sees one address and the session cookie
  stays `SameSite=Strict`.
- **The queue may forget its jobs,** because its free plan promises nothing. PostgreSQL
  knows which runs wait, and `JobRecovery` queues them again when a worker or Redis starts.
- **The API cannot ask Ollama,** so the worker writes its status to Redis every 10 seconds.
- **A worker holds the keys of the online version.** Only group members run one.

## End-to-end flow

The product target is:

```text
connect -> discover -> plan -> approve -> execute -> report
```

All of it is built, performance tests included.

## Security invariants

- JWT identity and role guards, not UI hiding, enforce authorization.
- Passwords use bcrypt; hashes never appear in responses, and neither they nor tokens in logs.
- The browser's session is in an `HttpOnly`, `SameSite=Strict` cookie, and changes made
  with it must come from an allowed origin.
- Signing out ends the session on the server too. A sign-in takes as long for an unknown
  email as for a wrong password, so it does not tell who has an account.
- Signing in with Google works by redirect, so no script of Google runs here. The page
  checks `state`; the server checks the signature, audience, age and nonce of the token.
- With a mail server, an account exists only after its address was confirmed, and the
  answer to a sign-up does not tell who has an account.
- Requests are limited per address, more strictly for signing in.
- The gateway's Content-Security-Policy runs only the site's own scripts and styles. The
  API's answers may not be run, framed or stored for somebody else.
- Outside a deployment, the API listens on this computer only (`API_HOST`).
- `server/test/route-access.e2e-spec.ts` asks every route without a session, as a developer
  and as a stranger to the project, so a new route without protection fails the tests.
- Browsers that open tested sites get none of the worker's secrets. They use Chromium's
  sandbox, except on Linux, where the worker's container is the wall. Containers run
  without administrator rights of the system.
- Secrets, authorization headers, cookies and API keys are redacted from logs,
  artifacts, AI prompts and audit metadata.
- SSRF controls validate schemes, hosts, DNS results and redirects before any
  outbound request.
- Discovery is read-only. Model and imported-script output is untrusted and
  cannot execute arbitrary JavaScript, shell commands or filesystem paths.
- Execution uses an allowlisted action DSL and isolated workers.
- Audit records are written only for successful authorized changes.
