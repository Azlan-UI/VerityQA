# VerityQA — Implementation Plan

**Status:** Foundation, authentication, projects and audit backend implemented (Phases 0–3, with open gaps). Revised 2026-12-18 to sequence the owner's expanded product definition. See §7 for current status.

**Source of truth:** `docs/PROJECT_SPEC.md`, derived from `docs/PRODUCT_DEFINITION.md` (2026-12-18, prevails where sources differ) and `docs/VerityQA_OpenCode_Project_Context.docx`. This plan sequences that specification; it does not add product requirements. Missing details remain in `docs/PROJECT_SPEC.md` §20 and must be resolved before the affected module starts.

---

## 1. Execution rules

1. **One module (or foundation slice) at a time.** Do not start a module until its dependencies are complete and verified.
2. **Within a phase: database → backend → frontend.** Entities/migrations land before services/controllers; APIs land before UI integration.
3. **Vertical verification at each gate.** Every module must have the smallest sufficient automated checks plus a manual or navigable check where UI/async behavior applies.
4. **No future-phase work.** Do not implement discovery, AI planning, execution or the local agent before their gate, even opportunistically.
5. **No architecture substitution.** React, NestJS, PostgreSQL, TypeORM, JWT/bcrypt, BullMQ/Redis, Crawlee/Playwright, Newman, k6 and local Ollama remain fixed. Prisma and paid services (including k6 Cloud) are prohibited.
6. **Ambiguities block implementation.** Resolve the relevant items in `docs/PROJECT_SPEC.md` §20 and record the decision in the spec/ADR before coding the affected behavior.
7. **Evidence before "done".** A module is complete only with commands run, results, tests added, docs updated and remaining issues listed.

**Area ownership:** work follows `CONTRIBUTING.md` (database, backend, frontend areas). Shared/root changes require coordination. This plan does not assign work to individuals.

---

## 2. Module dependency graph

```text
Phase 0  Foundation (repo, React shell, NestJS shell, Compose, env, CI stub)
   |
Phase 1  Database foundation (TypeORM config, first migration, seed strategy)
   |
   +--> Auth & Users ---> Projects & Audit ---> Connections ---> API Imports
   |                          |                     |                |
   |                          |                     +--> Discovery   |
   |                          v                                      |
   |                     Requirements <-----------------------------+
   |                          |
   |                          v
   |                    AI Planning & Test Cases <--- Discovery evidence
   |                          |
   |                          v
   |                    Test Runs & Execution <--- Jobs/Redis + Connections
   |                          |
   |                          v
   |                 Performance & Load (k6) <--- verified Environments
   |                          |
   |                          v
   |                     Reports & Reruns
   |
   +--> Admin (users + audit review)          Delivery (Postman, CI, docs, demo)
```

- **Cross-cutting:** audit logging starts with Projects and extends to selected workflows; job infrastructure is introduced before Discovery and reused by AI/Execution; security checks (SSRF, redaction, isolation) are applied at each boundary.
- **Database precedes backend:** entity/migration changes are reviewed before services depend on them.
- **Frontend follows its backend:** each screen consumes a verified API contract; mock data is seed/demo data only.
- **Admin and Reports are consumers:** they do not unblock the core workflow but are required for acceptance.
- **Performance follows Execution [Owner decision 2026-12-18]:** it reuses the job infrastructure, worker isolation, environment verification, evidence storage and run history built for functional execution. CS-301L minimums stay on the critical path ahead of it.

---

## 3. Phase and module sequence

### Phase 0 — Repository and application foundation

**Dependencies:** none.

**Scope (foundation only):** documented folder structure; React app with routing shell; NestJS app; independent `package.json`/lockfiles; root README and development scripts; `.env.example`; `.gitignore`; Docker Compose for PostgreSQL and Redis; Ollama kept configurable as a locally running service; placeholder architecture/API docs; CI stub. No auth, projects or other business features.

**Measurable exit criteria:**

- `client/` and `server/` each install, build and type-check with their documented commands; both dev servers start and serve a basic non-business shell/route.
- React Router renders at least a shell layout and placeholder routes without business logic.
- NestJS starts with `ValidationPipe`/config scaffolding only; no business modules or fake endpoints presented as features.
- Docker Compose starts PostgreSQL and Redis; health/connection checks pass. Ollama is configurable via environment settings and not a hard startup dependency.
- `.env.example` lists every variable used by the foundation with placeholders and no real secrets; README documents exact install/run/test commands.
- `.github/workflows/` contains a CI workflow that can at least install/build; quality checks are wired when scripts exist.
- No feature module from later phases exists.

**Verification evidence:** build/type-check output; dev-server startup proof; Compose service status; file tree; README command review.

---

### Phase 1 — Database foundation and shared conventions

**Dependencies:** Phase 0.

**Scope:** TypeORM data source configuration with PostgreSQL; migration tooling and initial baseline/first migration; naming/timestamp/UUID strategy; shared error response shape; config validation; seed strategy for non-sensitive demo data; test database approach.

**Status update (2026-11-25):** Implemented. `DATABASE_*` env vars preferred (`DB_*`/`POSTGRES_*` aliases supported). `synchronize=false`, UUID/timestamptz, migration CLI/DataSource, DB readiness endpoint (`GET /api/health/db`), redacted DB logging, app startup continues when DB unavailable. Initial core entities added: `User`, `Project` with enums, indexes, FK, cascade. Controlled admin seed via `npm run seed:admin` (env-provided credentials, bcrypt hash, no hardcoded password, no public admin registration). ERD: `docs/ERD.md`.

**Correction (2026-12-18 audit):** the `DataSource` is a custom global provider in `server/src/database/database.module.ts`, not `TypeOrmModule.forRootAsync`; feature modules use `TypeOrmModule.forFeature` against it. The test-database name (`DATABASE_TEST_NAME`/`DB_TEST_NAME`) is never read, so e2e tests run against the database named by `DATABASE_NAME`/`DB_NAME`. `database.module.int-spec.ts` is not matched by the Jest `testRegex` and never runs. See §7.

**Measurable exit criteria:**

- The app uses migrations (not `synchronize=true`) to create schema; migration up/down works on a clean PostgreSQL database. **Done for current core slice.**
- Base `User`/`Project` schema (or the first approved entity slice) exists with relations, constraints and indexes required by the spec. **Done:** `User`, `Project` entities/migration.
- Timestamps are UTC; identifiers follow the resolved strategy; JSONB is used only for flexible metadata. **Done for this slice.**
- Environment configuration fails fast on missing required values, without logging secrets. **Partial:** DB config redacted/validated; full app-wide fail-fast policy pending.
- Integration test or migration test proves schema creation and rollback. **Done:** migrations run/revert/run on local PostgreSQL; config/unit tests pass.

**Verification evidence:** migration commands/results, schema inspection, config-failure test, documented conventions.

**Open decisions required:** §20 items 1, 4, 9, 12, 23.

---

### Phase 2 — Authentication and user management

**Dependencies:** Phase 1.

**Scope:** register, login, logout, current profile; bcrypt hashing; JWT signing/validation; global auth guard strategy; `ADMIN`/`DEVELOPER` roles; seed admin without plaintext secrets; DTO validation; no token/hash leakage.

**Measurable exit criteria:**

- Valid registration creates a `DEVELOPER`; duplicate email returns the documented conflict response and creates no duplicate.
- Login returns a usable token; wrong credentials are rejected with safe errors.
- Protected endpoints reject missing/invalid/expired tokens with 401.
- `ADMIN`-only endpoints reject `DEVELOPER` with 403.
- Passwords, hashes and tokens never appear in responses, logs or audit metadata.
- Unit/integration tests cover valid login, invalid login, missing token and forbidden role; Postman auth tests (valid registration, duplicate email, valid login, protected route without token) pass. The forbidden-role Postman test is added as soon as an admin-only endpoint exists.
- Logout behavior matches the resolved strategy (revocation/refresh decision documented).

**Verification evidence:** tests, Postman run, endpoint transcripts, audit/log redaction check.

**Open decisions required:** §20 items 2, 21.

**Status update (2026-12-18 audit):** Implemented and verified by e2e tests against PostgreSQL (register, duplicate email, invalid DTO, login, wrong password, missing/invalid/expired token, profile, ADMIN-only route, stateless logout). Gaps: `JWT_SECRET` falls back to a hard-coded insecure default when unset; no rate limiting or lockout (§20 item 21); Postman auth tests not yet written.

---

### Phase 3 — Projects, ownership and audit foundation

**Dependencies:** Phase 2 (identity/roles); database foundation.

**Scope:** Project CRUD with ownership; project status/delete-or-archive semantics; audit logging for the selected important workflow; `AuditLog` entity and transactional audit writes. The admin-only audit review UI lands in Phase 12 (Administration), consuming these records.

**Measurable exit criteria:**

- A developer can create, list, view, update and delete/archive only their own projects.
- Cross-user access is rejected with the documented 403/404 policy; no data changes.
- Invalid DTOs return 400 and create nothing.
- Every successful selected create/update/delete writes an audit record with actor, action, entity type/ID and timestamp in the same transaction where practical.
- Unauthorized/failed operations create no success audit entry and no secret fields.
- Postman tests 6–8, 11–12 pass. Admin review of these records is verified in Phase 12 (test 13).
- Project listing supports the documented filter/pagination convention once decided.

**Verification evidence:** CRUD tests, ownership tests, audit rows before/after failed attempts, Postman results.

**Open decisions required:** §20 items 6, 7, 9, 23.

**Status update (2026-12-18 audit):** Backend implemented and verified by e2e tests: CRUD with archive-on-delete, cross-user 404, ADMIN access to all projects, transactional `AuditLog` writes with sanitized metadata, no audit entry on failed/unauthorized changes. `GET /api/admin/audit-logs` (ADMIN-only, filtered, paginated) was implemented early. Frontend Projects screens consume the real API (builds and type-checks; not yet manually verified in a browser). Gaps: Postman tests 6–8 and 11–12 not written; the 2026-12-18 definition says "deletion" while the implementation archives (§20 item 7).

---

### Phase 4 — Application connections and environments

**Dependencies:** Phase 3 (projects), database foundation.

**Scope:** register website/API target (`ApplicationConnection`); `Environment` entity (development/staging/testing) with its own base URL and non-secret configuration **[Owner decision 2026-12-18]**; allowed-host scope; production disabled by default; URL validation and SSRF gate primitives; schema support for target-ownership verification status (used by Phase 10); secret handling per resolved decision. `POST` and `GET /api/projects/:id/connections`. This phase also adds the 4th related entity and the second CRUD entity the CS-301L brief needs.

**Measurable exit criteria:**

- An authorized developer can register, list and view connections and environments for their project.
- Invalid schemes, malformed URLs, disallowed hosts, loopback/private/link-local/metadata targets and redirect/DNS rebinding cases are rejected by tests.
- Production targets are disabled by default; enabling requires the documented explicit path.
- Non-secret configuration is stored; test credentials are encrypted or externalized per the resolved strategy; nothing sensitive is returned.
- Connection API tests (authorized, unauthorized, invalid target) pass.

**Verification evidence:** unit tests for validator, integration/SSRF tests, API transcripts, stored-field inspection.

**Decisions:** §20 items 3, 24, 26 and 29 were resolved by the owner on 2026-12-19.

---

### Phase 5 — API imports (Postman and OpenAPI)

**Dependencies:** Phase 4 (connection/project scope).

**Scope:** upload last; Postman Collection SDK parser; OpenAPI parser for JSON and YAML **[Owner decision 2026-12-18]**; normalized `ApiEndpoint` records with a `source` field; evidence IDs; no automatic endpoint invocation; script inspection for later execution.

**Measurable exit criteria:**

- Valid Postman and OpenAPI (JSON and YAML) files import and produce normalized endpoints with method, path, summary/params/headers/auth/schema/examples where available.
- Unsupported/corrupt files are rejected with safe validation errors and no partial junk records.
- Import performs metadata extraction only; tests prove no outbound calls to imported endpoints occur during import.
- Endpoints are listed per project with ownership enforcement.
- Duplicate/updated imports follow the documented upsert/uniqueness rule.
- Automated parser tests cover representative and malformed fixtures.

**Verification evidence:** parser unit tests, import API tests, fixture outputs, network-call assertion.

**Decisions:** §20 item 25 was resolved for imports by the owner on 2026-12-19.

---

### Phase 6 — Website discovery

**Dependencies:** Phase 4 (connections), Phase 0 job infrastructure, Phase 1 schema.

**Scope:** BullMQ discovery queue; `DiscoveryRun` entity and records; `POST`/`GET /api/projects/:id/discovery-runs`; Crawlee + Playwright same-origin crawl; URL seeding; page/UI extraction (including search/filter and login/registration interfaces); passive capture of browser-generated network requests as candidate `ApiEndpoint`s **[Owner decision 2026-12-18]**; module grouping candidates; limits; read-only discovery.

**Measurable exit criteria:**

- Starting discovery returns promptly with a job/run ID and status; crawling never blocks the HTTP request.
- A controlled local test site yields a persisted page inventory (route, title, status, timestamp) and UI metadata (forms, inputs, labels, buttons, links/roles where available).
- Same-origin policy, depth/page/time/rate limits and cancellation are enforced; external links are recorded only.
- Protected/inaccessible pages are marked unknown/inaccessible, not fabricated.
- Discovery performs no form submissions, orders, messages or destructive actions (verified on the test site).
- Observed network requests are stored redacted, de-duplicated and marked `source = observed`; no request is triggered to produce them.
- SSRF checks apply before and during redirects/DNS changes.
- Job retry/failure/cancel paths are tested; errors are persisted.

**Verification evidence:** test-site crawl results, stored records, limit/cancel tests, read-only assertion (test-site state unchanged), queue/job logs.

**Open decisions required:** §20 items 11, 13, 18, 30.

---

### Phase 7 — Requirements and scope reconciliation

**Dependencies:** Phase 3 (projects), Phase 6/5 evidence (for comparison).

**Scope:** create/list/edit requirements; ownership; selected modules/test types; dependency/scope reconciliation logic and approval prompt.

**Measurable exit criteria:**

- Requirements are stored with author/project and only accessible to the owner.
- The system compares custom requirements/selected modules with discovered evidence.
- The documented Shopping Cart example produces an explained recommendation requiring explicit approval; no module is silently added.
- Unsupported/inferred behavior is labeled as an assumption or question, not fact.
- Invalid/empty requirements are rejected by DTO validation.
- Unit tests cover the dependency rule and approval gate.

**Verification evidence:** API tests, rule unit tests, transcript/screenshot of recommendation gate.

**Open decisions required:** §20 items 14, 25.

---

### Phase 8 — AI planning and test-case management

**Dependencies:** Phase 7 (requirements), Phase 6/5 (evidence), Phase 2 (identity), Phase 1 schema.

**Scope:** Ollama client (configurable URL/model, timeouts, bounded concurrency); evidence-bundle construction with redaction; JSON-schema-constrained output; backend validation/evidence checks/dedup; dependency and missing-scenario recommendations; test-case CRUD/review/approve/reject/archive with description, input data and assertions **[Owner decision 2026-12-18]**; `PATCH /api/test-cases/:id` and `POST /api/test-cases/:id/approve`; manual creation and deterministic templates when AI is unavailable.

**Measurable exit criteria:**

- With Ollama available, generation returns schema-valid drafts linked to existing evidence IDs; invalid JSON, unknown evidence, unsupported actions and duplicates are rejected or corrected.
- No secrets enter prompts or stored AI metadata; prompts contain only selected-scope, compact evidence.
- Generated cases are saved as `DRAFT`/`AI_GENERATED`; only `APPROVED` cases are eligible for runs.
- Manual case creation and template fallback work with Ollama stopped.
- Model tag/configuration is recorded for each AI planning operation.
- Test-case search/edit/approve/reject/archive enforce ownership and status transitions.
- Tests cover schema validation, evidence verification, dedup, fallback and approval gating.

**Verification evidence:** mocked-Ollama contract tests, live local-Ollama check (when available), validation tests, API/UI review flow, redaction inspection.

**Open decisions required:** §20 items 8, 11, 14, 16, 36.

---

### Phase 9 — Test runs, execution and failure evidence

**Dependencies:** Phase 8 (approved cases), Phase 4 (connections), Phase 0/6 jobs, Phase 1 schema.

**Scope:** run configuration and immutable snapshot targeting an `Environment`; validation/queueing; BullMQ execution workers; Playwright browser runs (screenshots, traces); the API testing and validation engine (spec §5.15) via Newman and the controlled HTTP runner; axe-core accessibility as a selectable type; allowlisted action DSL; cancellation (`POST /api/test-runs/:id/cancel`)/timeouts/bounded retries/concurrency; `EvidenceArtifact` entity and controlled artifact storage with redaction; result persistence including `INCONCLUSIVE`; AI failure hypothesis (sanitized). **[Owner decision 2026-12-18]**

**Measurable exit criteria:**

- Only approved in-scope cases can be queued; unauthorized/unsafe configurations are rejected before enqueue.
- `TestRun` transitions follow the specified lifecycle (`QUEUED` → preparing → running → passed/failed/partial/cancelled/error).
- At least one Playwright UI scenario and one API test execute end-to-end against a controlled target and persist results, duration and evidence.
- API validation reports per-endpoint results: assertions passed/failed, status code, sanitized response, duration.
- Evidence is stored as `EvidenceArtifact` records (screenshot, trace, log) with ownership-checked retrieval.
- The runner maps only allowlisted actions; arbitrary JavaScript/shell/path input is rejected by tests.
- Credentials/tokens/cookies/secret headers are redacted from logs, evidence and AI input.
- Retries, timeout, cancellation and worker-failure paths are tested.
- Reruns create new run/result records; history is not overwritten.
- AI failure analysis is labeled a hypothesis and never changes a result or code.

**Verification evidence:** execution tests, stored result/evidence records, redaction check, cancellation/retry tests, run lifecycle transcripts.

**Open decisions required:** §20 items 5, 11, 13, 18, 20, 22, 28 (if `TestRun` is shared with performance runs), 34.

---

### Phase 10 — Performance, load and capacity testing (k6) [Owner decision 2026-12-18]

**Dependencies:** Phase 9 (job/worker isolation, evidence storage, run history), Phase 4 (environments with verified ownership).

**Scope:** target-ownership verification flow; server-enforced caps; performance-run configuration (virtual users, concurrency, ramp-up, duration, requests per user, interaction sequence, think time, thresholds) for load, stress, spike, soak and capacity types; an isolated, resource-limited k6 worker running scripts generated only from a fixed template; aggregated and per-endpoint metrics persistence; threshold evaluation, bottleneck identification and capacity summary; AI performance-anomaly explanation labeled as a hypothesis; `POST /api/projects/:id/performance-runs`, `GET /api/performance-runs/:id`, `GET /api/performance-runs/:id/results`; Performance Analysis screen.

**Measurable exit criteria:**

- Runs against an unverified target, a production environment that hasn't been enabled, or a private/loopback/metadata address are rejected before queueing (tests).
- Configurations exceeding the caps are rejected with 400; caps are enforced on the server, not only in the UI.
- The generated k6 script comes only from the template; tests prove model- or user-supplied script fragments cannot reach the worker.
- A bounded load test against a team-controlled target persists metrics (virtual users, requests, request rate, error rate, average/median/p90/p95/p99 latency, throughput, timeouts, per-endpoint latency) and threshold outcomes.
- The report states the highest tested load meeting the thresholds, where degradation began, the endpoint that degraded first (when observed) and the limits of the test environment. It never claims universal capacity.
- Cancellation and hard time limits stop the worker; run history is immutable.
- Starting, cancelling and enabling production are audited; outputs contain no secrets.

**Verification evidence:** validation/cap/SSRF/verification tests, template-injection tests, a recorded run against the demo target, the stored metrics, a Performance Analysis screen check.

**Open decisions required:** §20 items 26, 27, 28, 33, 35.

---

### Phase 11 — Reports, history and reruns

**Dependencies:** Phase 9 (results), Phase 10 (performance metrics).

**Scope:** dashboard and project reports: run summary, passed/failed/blocked/skipped/inconclusive counts, API endpoint health, per-module outcomes, performance metrics and bottlenecks, duration, failure trends, historical comparison (`GET /api/projects/:id/reports/summary`, `GET /api/projects/:id/reports/history`), rerun-failed action; evidence links; MVP export behavior per resolved decision.

**Measurable exit criteria:**

- Owner can view current and previous run summaries and per-module/per-case evidence.
- Counts reconcile with `TestResult` records; no fabricated statuses.
- Rerun of failed cases creates a new run and preserves the prior one.
- Access is owner/role restricted.
- Trend/compare view handles zero-run and failed-run edge cases.
- Automated tests validate aggregation and authorization.

**Verification evidence:** aggregation unit tests, API tests, UI check of empty/normal/multi-run states.

**Open decisions required:** §20 item 19.

---

### Phase 12 — Administration

**Dependencies:** Phase 2 (roles), Phase 3 (audit data).

**Scope:** protected user management and account-status changes; audit-log review UI (the endpoint already exists); project and system-activity views; testing-infrastructure status (queues/workers) and administrative summaries **[Owner decision 2026-12-18]**; small MVP surface; no access to project secrets. The audit-log review UI and user status management can be pulled forward, because they only depend on Phases 2–3 and close CS-301L gaps.

**Measurable exit criteria:**

- `ADMIN` can list/manage user status and review audit logs; `DEVELOPER` receives 403.
- User status changes are guarded and audited as configured.
- Audit review supports the documented filters and exposes no secrets.
- Admin never gains automatic access to test-account credentials.
- Tests cover role enforcement and redaction.

**Verification evidence:** role tests, Postman 5/13, audit view check.

**Open decisions required:** §20 items 17, 37.

---

### Phase 13 — Delivery and demonstration

**Dependencies:** all MVP phases.

**Scope:** Postman collection (10+ tests), CI build + quality check, README/setup, `.env.example`, migrations/seeds, ERD/architecture/API docs, demo data, screenshots, deployment or approved local-demo path.

**Measurable exit criteria:**

- All `docs/PROJECT_SPEC.md` §17.3 MVP acceptance criteria are demonstrated.
- Postman suite covers the 13 specified cases (or at least the required 10 categories) and runs green.
- CI runs build plus lint or test on push/PR and passes.
- Clean-clone setup works from README with placeholders; no secrets committed; migrations and seed accounts are reproducible.
- Five+ functional React screens, eight+ endpoints across three+ modules, four+ related entities, CRUD on two core entities (Project and Test Case) and two enforced roles are evidenced.
- The live viva sequence in `docs/PROJECT_SPEC.md` §17.4 is rehearsed end-to-end.
- Local Docker demo (or approved deployment) is reproducible; Ollama requirement and fallback are documented.

**Verification evidence:** CI run URL/output, Postman report, clean setup transcript, acceptance-criteria checklist, demo walkthrough.

**Open decisions required:** §20 items 10, 20.

---

### Later phase — Local agent and optional enhancements

**Dependencies:** MVP delivery.

**Scope:** local Node.js agent for localhost testing; visual regression, scheduled runs, coverage mapping, real-visitor analytics from a connected analytics source, infrastructure metrics from a user-supplied monitoring source, advanced test repair. Not part of the first demo. (Load testing and accessibility moved into Phases 10 and 9 on 2026-12-18.)

**Exit criteria:** explicit scope approval; host/project allowlists; authenticated outbound job pickup; bounded local Playwright execution; no public exposure of localhost; all earlier acceptance criteria still pass.

---

## 4. Requirement-to-phase traceability

| Spec requirement / acceptance criterion | Planned phase |
| --- | --- |
| Responsive React app, 5+ screens, Context API, custom hook, controlled forms | 0, 2–10, 12 |
| NestJS modular structure, DTO validation, consistent errors | 0–11 |
| PostgreSQL + TypeORM entities/relations/migrations | 1–11 |
| JWT + bcrypt + `ADMIN`/`DEVELOPER` guards and ownership | 2, 3 |
| Project CRUD | 3 |
| Connection registration, environment constraints, SSRF controls | 4 |
| Postman/OpenAPI metadata import, no auto-invocation | 5 |
| Crawlee + Playwright same-origin read-only discovery | 6 |
| Requirements, inferred dependency approval | 7 |
| Local Ollama/Qwen structured planning, validation, evidence checks, manual fallback | 8 |
| Test case review/approve/archive; only approved executable | 8 |
| BullMQ/Redis runs; Playwright + Newman; lifecycle; redaction; reruns | 9 |
| API testing and validation engine; `EvidenceArtifact`; `INCONCLUSIVE`; run cancel; accessibility type | 9 |
| Environments; target verification schema | 4 |
| `DiscoveryRun`; passive network-request capture; OpenAPI YAML | 6, 5 |
| Performance/load/stress/spike/soak/capacity with k6; caps; verified targets; metrics; capacity report | 10 |
| Results, reports, history, evidence, historical comparison | 11 |
| Audit trail on successful changes; no success on failure/unauthorized | 3, 12 |
| Admin users, audit review, system activity, infrastructure status; role enforcement | 12 |
| 10+ Postman tests, CI, README, `.env.example`, migrations/seeds, demo | 13 |
| Localhost agent, real-visitor analytics, infrastructure metrics and optional enhancements | Later |

---

## 5. Ambiguity resolution gates

| Gate | Resolve before | Spec §20 items |
| --- | --- | --- |
| Foundation decisions | Phase 0/1 | 1, 4, 9, 11, 12, 23 |
| Auth contract | Phase 2 | 2, 21 |
| Project/audit contract | Phase 3 | 6, 7, 9, 23 |
| Connection security and environments | Phase 4 | 3, 24, 26, 29 |
| Import contract | Phase 5 | 25 |
| Crawl/job limits and network capture | Phase 6 | 11, 13, 18, 30 |
| Scope inference rules | Phase 7 | 14, 25 |
| AI contract/status model | Phase 8 | 8, 11, 14, 16, 36 |
| Execution/evidence contract | Phase 9 | 5, 11, 13, 18, 20, 22, 28, 34 |
| Performance safety and data model | Phase 10 | 26, 27, 28, 33, 35 |
| Reports/export | Phase 11 | 19 |
| Admin scope | Phase 12 | 17, 37 |
| Delivery/demo | Phase 13 | 10, 20 |
| Analytics and infrastructure metrics | Later | 31, 32 |

Unresolved ambiguities are not implemented by assumption. Record each decision in `docs/PROJECT_SPEC.md` (or an ADR under `docs/`) and adjust this plan if a decision changes dependencies or scope.

---

## 6. Definition of done (per module)

A module is done only when all of the following are true:

- [ ] Database changes are represented by a working migration (up/down) and documented relations/constraints.
- [ ] Backend behavior is implemented in services with controllers limited to HTTP concerns; DTO validation and authorization are enforced server-side.
- [ ] Frontend integration (when applicable) consumes the real API and handles loading, empty, success and error states; no hard-coded final data.
- [ ] Automated checks exist for happy path, validation failure, unauthorized access and ownership where applicable.
- [ ] The documented build/lint/type-check/test commands were run and passed; results are recorded.
- [ ] Postman tests relevant to the module pass (and the collection remains at 10+ by delivery).
- [ ] Secrets, tokens and sensitive headers are absent from responses, logs, artifacts and AI inputs.
- [ ] Async work is bounded (timeouts, retries, concurrency) and does not block API requests.
- [ ] Docs (`README.md`, `docs/`, `.env.example`) reflect new commands, config or contracts.
- [ ] No future-phase scope was added and no architectural substitution occurred.
- [ ] Remaining issues/ambiguities are listed with owners and target gates.

---

## 7. Current status

**As of 2026-12-20:**

| Phase | Status |
| --- | --- |
| 0 Foundation | Implemented. CI passes on `main` and every PR: separate server and client jobs; the server job runs migrations and e2e against a disposable PostgreSQL service. |
| 1 Database foundation | Implemented: `User`, `Project`, `AuditLog`; 4 migrations; admin seed; one config resolver; test mode uses only `DATABASE_TEST_NAME`. |
| 2 Auth | Implemented and verified by e2e tests. `JWT_SECRET` (32+ chars) is required outside tests. |
| 3 Projects and audit | Implemented and verified by e2e tests; frontend screens integrated. |
| 4 Connections | Implemented: `ApplicationConnection` and `Environment`, SSRF gate, encrypted test accounts, API and UI; verified by unit and e2e tests. |
| 5 API imports | Implemented: `ApiEndpoint`, Postman v2.x and OpenAPI 3.x (JSON/YAML) parsers, upload and list API, and UI; verified by unit and e2e tests, including that imported hosts are never contacted. |
| 6 Website discovery | Implemented: `DiscoveryRun` and `DiscoveredPage`, BullMQ queue, separate worker process, read-only Crawlee/Playwright crawler behind a checking proxy, API; verified by e2e tests against a local test site. Discovery does not sign in, so protected pages are only marked as protected. |
| 7 Requirements | Implemented: `Requirement`, fixed scope rules, evidence comparison, approval gate, API and UI; verified by unit and e2e tests. |
| 8 AI planning | Implemented: `PlanningRun` and `TestCase`, test-case API with review gate, templates, Ollama client, planning worker and UI; verified by unit and e2e tests with a stand-in for Ollama, and by hand with `qwen3.5:4b` (10 drafts for two modules in about a minute on an RTX 4050 laptop GPU, plus about 80 seconds the first time the model loads). |
| 9 Execution | Implemented: `TestRun`, `TestResult` and `EvidenceArtifact`, run API, worker with browser, API and accessibility checks, redacted evidence, cancellation, retry, AI explanations and UI; verified by unit and e2e tests against a demo shop in a real browser, and by hand with `qwen3.5:4b`. Newman is not built (spec §20 item 38). |
| 10 Performance | Implemented: ownership verification, `PerformanceRun`, run API, k6 worker with one fixed script, live results, capacity result, cancellation, AI explanations and UI; verified by unit tests, by e2e tests that run real k6 against a local API, and by hand with `qwen3.5:4b`. |
| 11 Reports | Implemented: summary, history, comparisons, dashboard, CSV files, pages that print to PDF and UI; verified by unit and e2e tests, and by hand in a browser with several runs and an empty project. |
| 12 Administration | Implemented: accounts, project moderation, service and queue status, counts and the audit log, with screens; verified by unit and e2e tests, Postman cases 5 and 13, and a browser check. |
| 13 Delivery | Implemented: local demo with its own target, demo accounts and project, Postman suite with all 13 cases, both run in CI; screenshots, setup guide and acceptance checklist in `docs/DEMO.md`. The viva sequence was rehearsed in a browser, `qwen3.5:4b` included. Open: the instructor's approval of a local demo (spec §20 item 10) and Newman for imported collections (item 38). `local-agent/` is a placeholder. |

**Hardening (2026-12-26):** session cookie, request limits, repeated-request protection, time limits, Redis cache, compression, request log, response times, tracing, circuit breaker, backups, and a Docker deployment with a load balancer and automatic rollback; verified by e2e tests and by a CI job that deploys a broken version. Screens got skeletons, search while typing, page transitions and changes that show at once.

**Pre-Phase-4 fixes (all done 2026-12-18):** e2e isolated to the test database and emptied after each suite (PR #5 and the backend fixes PR); JWT fallback secret removed; CI fixed (PRs #2, #3, #4); all three branches merged into `main` through reviewed PRs #1–#5; README, architecture and API docs refreshed. Also: health 503 no longer leaks DB details, project search escapes wildcards, repeated archives aren't re-audited, duplicate guards and the duplicate email index removed.

**CS-301L gaps still open:** none in the software. See the checklist in `docs/DEMO.md`.

**Documentation:** `docs/PRODUCT_DEFINITION.md` added and `docs/PROJECT_SPEC.md`, `AGENTS.md` and this plan revised on 2026-12-18 for the expanded product definition (k6 performance testing, `Environment`/`DiscoveryRun`/`EvidenceArtifact`, expanded API and screens).

**Next executable gate:** the later phase (local agent and optional enhancements), after explicit scope approval.
