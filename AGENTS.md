# AGENTS.md — VerityQA

## Product purpose and ultimate goal

VerityQA is a developer-focused, AI-assisted software testing, API validation, performance analysis and quality-assurance platform. A developer connects an authorized website and/or imports Postman/OpenAPI definitions; the platform discovers accessible pages, UI controls, network requests and API operations; a local LLM recommends coverage and generates structured, reviewable test cases; approved tests run through Playwright, Newman and a controlled HTTP runner; bounded performance tests run through k6 against verified targets; and the platform stores evidence-backed results, metrics, failure analysis and history. The ultimate goal is a working full-stack MVP that satisfies CS-301L and demonstrates a complete connect → discover → plan → approve → execute → report workflow without paid AI or paid testing services, followed by performance testing.

**Source of truth:** `docs/PROJECT_SPEC.md`. It is derived from `docs/PRODUCT_DEFINITION.md` (the owner's expanded definition of 2026-12-18, which prevails where the sources differ) and `docs/VerityQA_OpenCode_Project_Context.docx`. Do not invent requirements, silently change architecture, or guess missing details. Record ambiguities (spec §20) and resolve them with the project owner before implementing the affected module. Build only in the current phase (`docs/IMPLEMENTATION_PLAN.md`); do not implement future features early.

## Mandatory technology stack

- Frontend: React.js with TypeScript, React Router, Context API and custom hooks, reusable components, controlled forms, responsive screens (HTML5/CSS3).
- Backend: Node.js with NestJS (modules, controllers, services, DTOs, guards, dependency injection).
- Database: PostgreSQL.
- ORM: **TypeORM only** (entities, relations, repositories, migrations). Never introduce Prisma or replace TypeORM.
- Auth: JWT access tokens and bcrypt password hashing; roles `ADMIN` and `DEVELOPER` enforced by NestJS guards.
- Discovery: Crawlee + Playwright; same-origin scope, read-only discovery; passive capture of browser-generated network requests.
- API import: Postman Collection SDK for collections; an OpenAPI parser for OpenAPI JSON/YAML. Import is metadata only.
- API execution: Newman for approved Postman collections; controlled HTTP runner for supported generated checks.
- Performance/load testing: **k6** (self-hosted open source) in an isolated worker, with scripts generated only from a fixed template. Never k6 Cloud or another paid load service. Playwright is not a load-testing tool.
- Accessibility testing: axe-core through Playwright, as a selectable test type.
- Jobs/queue: BullMQ + Redis.
- In-product AI: local Ollama serving Qwen3.5 4B (`qwen3.5:4b`). No paid AI API, no paid testing service, and no dependency on an uncertain free-tier inference endpoint.
- Development AI only: coding assistants — currently Claude Opus 5.5 (Claude Code); originally DeepSeek V4.1 Flash in OpenCode — are development tools. They must never become a runtime dependency of VerityQA.
- Quality/delivery: Jest/Supertest, Postman, GitHub Actions, Docker Compose.

## Module boundaries

- `client/**`: React frontend, routing, layouts, components, Context API, API client, validation and responsive UI.
- `server/src/**`: NestJS application. Business logic belongs in services, not controllers. Feature modules must not reach into another module's internals; use exported services/DTOs.
- `server/src/database/**` and feature `entities/`: TypeORM configuration, entities, migrations and seeds.
- `server/src/jobs/**`: BullMQ queues and processors; workers must be isolated from the API request/response cycle.
- `local-agent/**`: placeholder now; later-phase localhost runner CLI. Do not implement early.
- `docs/**`: specs, ERD, architecture, API contract and plans.
- `postman/**`: exported Postman collection and tests.
- Shared/root files (`.env.example`, Docker files, CI, root scripts, `AGENTS.md`, `CONTRIBUTING.md`) require coordination and must not be changed arbitrarily.

## Required folder structure

```text
verityqa/
├── client/                 # React app (src/app, components, context, hooks, lib, features, types)
├── server/                 # NestJS app (src/common, config, database, feature modules, jobs, test)
├── local-agent/            # Later: localhost runner CLI
├── postman/                # VerityQA.postman_collection.json
├── docs/                   # PRODUCT_DEFINITION, PROJECT_SPEC, IMPLEMENTATION_PLAN, ERD, architecture, API
├── .github/workflows/      # CI
├── docker-compose.yml      # PostgreSQL and Redis for local dev; Ollama configurable
├── .env.example
├── .gitignore
└── README.md
```

Keep frontend and backend as independent packages with their own `package.json` and lockfile. Do not share runtime dependencies across the boundary.

## Architectural and database conventions

- API style: versionless `/api/...` REST JSON routes; DTO validation with `class-validator` + `ValidationPipe`; meaningful HTTP status codes; consistent error responses.
- Backend flow: controller → service → TypeORM repository. Guards enforce JWT identity, role and ownership; frontend hiding is never authorization.
- TypeORM: `@Entity`, UUID primary keys (unless the owner approves another consistent strategy), explicit relations, indexes on `projectId`/`status`/`createdAt`/`testRunId`, JSONB only for flexible metadata, transactions for writes that also create audit records.
- Migrations are the schema source of truth. Never rely on `synchronize=true` in final/production configuration. Keep migration up/down functional.
- Timestamps in UTC; immutable run history (reruns create new `TestRun`/`TestResult` records; the same applies to performance runs).
- Evidence files (screenshots, traces, logs, k6 output) are stored in controlled artifact storage and referenced by `EvidenceArtifact` records, never inlined as large blobs.
- Async work goes through BullMQ; crawl/AI/execution/performance jobs must not block API requests. Bound retries, timeouts and concurrency.
- AI output is untrusted draft data: validate against DTOs/JSON schema, verify evidence IDs, reject unsupported actions, deduplicate, and require developer approval before execution.
- Execution uses a small allowlisted action DSL mapped to Playwright/controlled HTTP operations. Never execute arbitrary model-generated JavaScript, shell commands or filesystem paths.
- k6 scripts are JavaScript: generate them only from a fixed, reviewed template filled with validated configuration values. Never execute model-generated or user-supplied k6 script code.

## Security restrictions

- Never commit `.env`, real secrets, tokens, passwords, keys or credentials. Use `.env.example` placeholders only.
- Keep DB/JWT/encryption/provider secrets in environment variables or a secret store.
- bcrypt for passwords; never return password hashes or tokens in responses or logs.
- Redact `Authorization` headers, cookies, passwords, API keys and secrets from logs, artifacts, AI prompts and audit metadata.
- SSRF protection: validate scheme/host, resolve DNS, block loopback/private/link-local/cloud-metadata ranges, enforce host allowlists, and re-check after redirects/DNS changes.
- Discovery is read-only. No form submissions, orders, messages or destructive actions during discovery. Network requests are only observed passively, never triggered.
- Run browser/API/performance jobs in isolated, resource-limited workers/containers; inspect imported Postman scripts before execution.
- Performance tests: only against environments whose ownership has been **verified** (spec §15.4); server-enforced caps on virtual users, request rate, duration and concurrent runs; production disabled by default and never targeted silently; SSRF rules apply to every target host; starting, cancelling and enabling production are audited.
- Audit only successful authorized changes; failed/unauthorized attempts must not create success audit entries.

## Free/open-source AI requirements

- Runtime AI is local Ollama + `qwen3.5:4b`; configurable base URL/model; normally `http://localhost:11434/api/chat`. Do not expose Ollama publicly.
- Start with an 8K working context, compact evidence and low concurrency; benchmark before raising limits.
- The application must work with AI unavailable: manual test-case creation and deterministic templates are required fallbacks.
- AI may recommend and draft; deterministic tools execute approved tests and take measurements. AI failure and performance analysis is a hypothesis, never a root-cause claim without evidence. Performance reports never claim a universal production capacity.
- No OpenAI/Anthropic/Google/DeepSeek API keys, no paid model APIs and no paid browser/grid subscriptions in the runtime.

## Development and testing rules

- Implement and verify **one module at a time** (or one foundation slice at a time). Within a phase: database → backend → frontend. Do not begin the next module until the current module's acceptance criteria and verification pass.
- Before changing code, read the relevant spec section and existing conventions; reuse existing components/utilities.
- Every module must include the smallest sufficient verification: unit and/or integration tests, e2e/API tests where applicable, and a manual/navigable check for UI. Run available build, lint, type-check and test commands and fix failures. Do not claim success without executing the checks.
- Maintain the Postman suite (at least 10 tests by delivery) covering valid CRUD, invalid DTO, missing/expired token, forbidden role and an end-to-end workflow. CI must run at least a build and one quality check (lint or test).
- Update docs (`docs/`, `README.md`, `.env.example`) when commands, configuration or contracts change. Document exact commands in `README.md`; keep secrets out of all documentation.
- No empty/artificial commits. Follow `CONTRIBUTING.md` for branch ownership, commit identity, messaging and attribution. Commit only when explicitly requested.
- Before declaring a module complete, provide evidence: commands run, results, and any remaining ambiguity or follow-up.

## Never

- Never replace NestJS with Express, TypeORM with Prisma, PostgreSQL with another database, or React with another framework.
- Never add paid AI/testing services or make core workflows depend on them.
- Never implement authentication, discovery, AI planning, execution or performance testing before their planned phase and explicit instruction.
- Never run untrusted model or collection output directly in the API process.
- Never let VerityQA generate load against a target whose ownership has not been verified.
- Never commit generated artifacts, `node_modules`, secrets, logs or local database files.
