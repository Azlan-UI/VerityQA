# VerityQA — Implementation Plan

**Status:** Planning and specification stage. No business functionality is implemented.

**Source of truth:** `docs/PROJECT_SPEC.md` (derived from `docs/VerityQA_OpenCode_Project_Context.docx`). This plan sequences that specification; it does not add product requirements. Missing details remain in `docs/PROJECT_SPEC.md` §20 and must be resolved before the affected module starts.

---

## 1. Execution rules

1. **One module (or foundation slice) at a time.** Do not start a module until its dependencies are complete and verified.
2. **Within a phase: database → backend → frontend.** Entities/migrations land before services/controllers; APIs land before UI integration.
3. **Vertical verification at each gate.** Every module must have the smallest sufficient automated checks plus a manual or navigable check where UI/async behavior applies.
4. **No future-phase work.** Do not implement discovery, AI planning, execution or the local agent before their gate, even opportunistically.
5. **No architecture substitution.** React, NestJS, PostgreSQL, TypeORM, JWT/bcrypt, BullMQ/Redis, Crawlee/Playwright, Newman and local Ollama remain fixed. Prisma and paid services are prohibited.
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
   |                     Reports & Reruns
   |
   +--> Admin (users + audit review)          Delivery (Postman, CI, docs, demo)
```

- **Cross-cutting:** audit logging starts with Projects and extends to selected workflows; job infrastructure is introduced before Discovery and reused by AI/Execution; security checks (SSRF, redaction, isolation) are applied at each boundary.
- **Database precedes backend:** entity/migration changes are reviewed before services depend on them.
- **Frontend follows its backend:** each screen consumes a verified API contract; mock data is seed/demo data only.
- **Admin and Reports are consumers:** they do not unblock the core workflow but are required for acceptance.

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

**Status update (2026-11-25):** Implemented. `DATABASE_*` env vars preferred (`DB_*`/`POSTGRES_*` aliases supported). TypeORM `forRootAsync` + ConfigService, `synchronize=false`, UUID/timestamptz, migration CLI/DataSource, DB readiness endpoint (`GET /api/health/db`), redacted DB logging, app startup continues when DB unavailable. Initial core entities added: `User`, `Project` with enums, indexes, FK, cascade. Controlled admin seed via `npm run seed:admin` (env-provided credentials, bcrypt hash, no hardcoded password, no public admin registration). ERD: `docs/ERD.md`.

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

---

### Phase 3 — Projects, ownership and audit foundation

**Dependencies:** Phase 2 (identity/roles); database foundation.

**Scope:** Project CRUD with ownership; project status/delete-or-archive semantics; audit logging for the selected important workflow; `AuditLog` entity and transactional audit writes. The admin-only audit review endpoint and UI land in Phase 11, consuming these records.

**Measurable exit criteria:**

- A developer can create, list, view, update and delete/archive only their own projects.
- Cross-user access is rejected with the documented 403/404 policy; no data changes.
- Invalid DTOs return 400 and create nothing.
- Every successful selected create/update/delete writes an audit record with actor, action, entity type/ID and timestamp in the same transaction where practical.
- Unauthorized/failed operations create no success audit entry and no secret fields.
- Postman tests 6–8, 11–12 pass. Admin review of these records is verified in Phase 11 (test 13).
- Project listing supports the documented filter/pagination convention once decided.

**Verification evidence:** CRUD tests, ownership tests, audit rows before/after failed attempts, Postman results.

**Open decisions required:** §20 items 6, 7, 9, 23.

---

### Phase 4 — Application connections and environments

**Dependencies:** Phase 3 (projects), database foundation.

**Scope:** register website/API target; environment labels; allowed-host scope; production disabled by default; URL validation and SSRF gate primitives; secret handling per resolved decision.

**Measurable exit criteria:**

- An authorized developer can register and view a connection for their project.
- Invalid schemes, malformed URLs, disallowed hosts, loopback/private/link-local/metadata targets and redirect/DNS rebinding cases are rejected by tests.
- Production targets are disabled by default; enabling requires the documented explicit path.
- Non-secret configuration is stored; test credentials are encrypted or externalized per the resolved strategy; nothing sensitive is returned.
- Connection API tests (authorized, unauthorized, invalid target) pass.

**Verification evidence:** unit tests for validator, integration/SSRF tests, API transcripts, stored-field inspection.

**Open decisions required:** §20 items 3, 24.

---

### Phase 5 — API imports (Postman and OpenAPI)

**Dependencies:** Phase 4 (connection/project scope).

**Scope:** upload last; Postman collection parser; OpenAPI parser; normalized `ApiEndpoint` records; evidence IDs; no automatic endpoint invocation; script inspection for later execution.

**Measurable exit criteria:**

- Valid Postman/OpenAPI files import and produce normalized endpoints with method, path, summary/params/schema/examples where available.
- Unsupported/corrupt files are rejected with safe validation errors and no partial junk records.
- Import performs metadata extraction only; tests prove no outbound calls to imported endpoints occur during import.
- Endpoints are listed per project with ownership enforcement.
- Duplicate/updated imports follow the documented upsert/uniqueness rule.
- Automated parser tests cover representative and malformed fixtures.

**Verification evidence:** parser unit tests, import API tests, fixture outputs, network-call assertion.

**Open decisions required:** §20 item 25 (import contract details).

---

### Phase 6 — Website discovery

**Dependencies:** Phase 4 (connections), Phase 0 job infrastructure, Phase 1 schema.

**Scope:** BullMQ discovery queue; `DiscoveryRun` records; Crawlee + Playwright same-origin crawl; URL seeding; page/UI extraction; module grouping candidates; limits; read-only discovery.

**Measurable exit criteria:**

- Starting discovery returns promptly with a job/run ID and status; crawling never blocks the HTTP request.
- A controlled local test site yields a persisted page inventory (route, title, status, timestamp) and UI metadata (forms, inputs, labels, buttons, links/roles where available).
- Same-origin policy, depth/page/time/rate limits and cancellation are enforced; external links are recorded only.
- Protected/inaccessible pages are marked unknown/inaccessible, not fabricated.
- Discovery performs no form submissions, orders, messages or destructive actions (verified on the test site).
- SSRF checks apply before and during redirects/DNS changes.
- Job retry/failure/cancel paths are tested; errors are persisted.

**Verification evidence:** test-site crawl results, stored records, limit/cancel tests, read-only assertion (test-site state unchanged), queue/job logs.

**Open decisions required:** §20 items 11, 13, 18.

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

**Scope:** Ollama client (configurable URL/model, timeouts, bounded concurrency); evidence-bundle construction with redaction; JSON-schema-constrained output; backend validation/evidence checks/dedup; dependency recommendation display; test-case CRUD/review/approve/archive; manual creation and deterministic templates when AI is unavailable.

**Measurable exit criteria:**

- With Ollama available, generation returns schema-valid drafts linked to existing evidence IDs; invalid JSON, unknown evidence, unsupported actions and duplicates are rejected or corrected.
- No secrets enter prompts or stored AI metadata; prompts contain only selected-scope, compact evidence.
- Generated cases are saved as `DRAFT`/`AI_GENERATED`; only `APPROVED` cases are eligible for runs.
- Manual case creation and template fallback work with Ollama stopped.
- Model tag/configuration is recorded for each AI planning operation.
- Test-case search/edit/approve/archive enforce ownership and status transitions.
- Tests cover schema validation, evidence verification, dedup, fallback and approval gating.

**Verification evidence:** mocked-Ollama contract tests, live local-Ollama check (when available), validation tests, API/UI review flow, redaction inspection.

**Open decisions required:** §20 items 8, 11, 14, 16.

---

### Phase 9 — Test runs, execution and failure evidence

**Dependencies:** Phase 8 (approved cases), Phase 4 (connections), Phase 0/6 jobs, Phase 1 schema.

**Scope:** run configuration and immutable snapshot; validation/queueing; BullMQ execution workers; Playwright browser runs; Newman/controlled API runs; allowlisted action DSL; cancellation/timeouts/bounded retries/concurrency; artifact capture/redaction; result persistence; AI failure hypothesis (sanitized).

**Measurable exit criteria:**

- Only approved in-scope cases can be queued; unauthorized/unsafe configurations are rejected before enqueue.
- `TestRun` transitions follow the specified lifecycle (`QUEUED` → preparing → running → passed/failed/partial/cancelled/error).
- At least one Playwright UI scenario and one API test execute end-to-end against a controlled target and persist results, duration and evidence.
- The runner maps only allowlisted actions; arbitrary JavaScript/shell/path input is rejected by tests.
- Credentials/tokens/cookies/secret headers are redacted from logs, evidence and AI input.
- Retries, timeout, cancellation and worker-failure paths are tested.
- Reruns create new run/result records; history is not overwritten.
- AI failure analysis is labeled a hypothesis and never changes a result or code.

**Verification evidence:** execution tests, stored result/evidence records, redaction check, cancellation/retry tests, run lifecycle transcripts.

**Open decisions required:** §20 items 5, 11, 13, 18, 22.

---

### Phase 10 — Reports, history and reruns

**Dependencies:** Phase 9 (results).

**Scope:** run summary, pass/fail/blocked/skipped counts, per-module outcomes, duration, failure trends, prior-run comparison, rerun-failed action; evidence links; MVP export behavior per resolved decision.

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

### Phase 11 — Administration

**Dependencies:** Phase 2 (roles), Phase 3 (audit data).

**Scope:** protected user-status management and audit-log review; small MVP surface; no access to project secrets.

**Measurable exit criteria:**

- `ADMIN` can list/manage user status and review audit logs; `DEVELOPER` receives 403.
- User status changes are guarded and audited as configured.
- Audit review supports the documented filters and exposes no secrets.
- Admin never gains automatic access to test-account credentials.
- Tests cover role enforcement and redaction.

**Verification evidence:** role tests, Postman 5/13, audit view check.

**Open decisions required:** §20 item 17.

---

### Phase 12 — Delivery and demonstration

**Dependencies:** all MVP phases.

**Scope:** Postman collection (10+ tests), CI build + quality check, README/setup, `.env.example`, migrations/seeds, ERD/architecture/API docs, demo data, screenshots, deployment or approved local-demo path.

**Measurable exit criteria:**

- All `docs/PROJECT_SPEC.md` §17.3 MVP acceptance criteria are demonstrated.
- Postman suite covers the 13 specified cases (or at least the required 10 categories) and runs green.
- CI runs build plus lint or test on push/PR and passes.
- Clean-clone setup works from README with placeholders; no secrets committed; migrations and seed accounts are reproducible.
- Five+ functional React screens, eight+ endpoints across three+ modules, four+ related entities and two enforced roles are evidenced.
- The live viva sequence in `docs/PROJECT_SPEC.md` §17.4 is rehearsed end-to-end.
- Local Docker demo (or approved deployment) is reproducible; Ollama requirement and fallback are documented.

**Verification evidence:** CI run URL/output, Postman report, clean setup transcript, acceptance-criteria checklist, demo walkthrough.

**Open decisions required:** §20 items 10, 20.

---

### Later phase — Local agent and optional enhancements

**Dependencies:** MVP delivery.

**Scope:** local Node.js agent for localhost testing; optional accessibility (axe-core), visual regression, scheduled runs, coverage mapping, load testing, advanced test repair. Not part of the first demo.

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
| Results, reports, history, evidence | 10 |
| Audit trail on successful changes; no success on failure/unauthorized | 3, 11 |
| Admin audit review; role enforcement | 11 |
| 10+ Postman tests, CI, README, `.env.example`, migrations/seeds, demo | 12 |
| Localhost agent and optional enhancements | Later |

---

## 5. Ambiguity resolution gates

| Gate | Resolve before | Spec §20 items |
| --- | --- | --- |
| Foundation decisions | Phase 0/1 | 1, 4, 9, 11, 12, 23 |
| Auth contract | Phase 2 | 2, 21 |
| Project/audit contract | Phase 3 | 6, 7, 9, 23 |
| Connection security | Phase 4 | 3, 24 |
| Import contract | Phase 5 | 25 |
| Crawl/job limits | Phase 6 | 11, 13, 18 |
| Scope inference rules | Phase 7 | 14, 25 |
| AI contract/status model | Phase 8 | 8, 11, 14, 16 |
| Execution/evidence contract | Phase 9 | 5, 11, 13, 18, 22 |
| Reports/export | Phase 10 | 19 |
| Admin scope | Phase 11 | 17 |
| Delivery/demo and accessibility scope | Phase 12 | 10, 20 |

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

- Specification DOCX extracted and preserved; `docs/PROJECT_SPEC.md` created with source-coverage verification.
- `AGENTS.md` created with mandatory stack, boundaries, security, AI and verification rules.
- This implementation plan created.
- **No application code, dependencies, Docker services or business modules have been implemented yet.** The next executable gate is Phase 0, subject to explicit instruction.
