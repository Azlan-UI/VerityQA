# VerityQA

VerityQA is a developer-focused, AI-assisted software testing and
quality-assurance platform. Implemented so far (Phases 0–6):

- **Foundation:** React + TypeScript client, NestJS API, PostgreSQL through
  TypeORM migrations, Docker Compose, CI.
- **Authentication:** registration, login, JWT access tokens, `ADMIN` and
  `DEVELOPER` roles enforced by global guards.
- **Projects:** owner-scoped create, list/search, view, edit and archive, in the
  API and the UI.
- **Connections:** websites and APIs a developer is authorized to test, with
  development, staging, testing and production environments, SSRF checks and
  encrypted test accounts.
- **API imports:** Postman collections and OpenAPI 3 files (JSON or YAML) become
  a searchable endpoint list. Importing never calls the API.
- **Website discovery:** a background worker opens a site's pages in a headless
  browser and lists pages, forms, controls and API calls, without changing
  anything on the site.
- **Requirements:** a developer describes what to test in plain words and picks
  modules and test types. VerityQA compares that with what it found, suggests
  missing modules and waits for approval.
- **Test cases:** drafted by a local AI model, from fixed templates or by hand.
  Only cases a developer has approved can run.
- **Test runs:** the worker runs approved tests in a headless browser or as
  API requests, checks accessibility, and keeps screenshots, logs and traces without
  passwords. The AI model can suggest why a test failed.
- **Performance tests:** k6 simulates up to 50 users on chosen API endpoints and
  shows which load still met the pass mark and what slowed down first. Only
  targets whose ownership was proven can be tested.
- **Reports:** the current state of every approved test, API endpoint health,
  run history, comparison of two runs, CSV files and pages that print to PDF.
- **Administration:** administrators can disable accounts, archive projects,
  review the audit log, and see whether Redis, the worker and the AI model run.
  They cannot delete anything or see the passwords of test accounts.
- **Audit:** transactional, sanitized audit records of important changes.

The remaining phase is in `docs/IMPLEMENTATION_PLAN.md`.

## Stack

- Client: React, TypeScript, Vite, React Router and Context API.
- Server: Node.js, NestJS, TypeORM (from Phase 1), PostgreSQL.
- Jobs: BullMQ with Redis (from the jobs phase).
- Discovery and execution: Crawlee, Playwright, a controlled HTTP runner and
  axe-core. Newman is planned.
- Performance and load testing: k6, self-hosted, against verified targets only.
- Local AI: Ollama with `qwen3.5:4b`, to draft test cases (optional; never a
  startup dependency).
- Quality: Jest, Supertest, Postman, GitHub Actions.

The runtime must not depend on paid AI or paid testing services. See
`AGENTS.md` and `docs/PROJECT_SPEC.md` for the complete constraints.

## Prerequisites

- Node.js 20.19 or newer (Node 24 recommended)
- npm 10 or newer
- Docker with Compose v2 for local PostgreSQL and Redis
- Ollama, only to draft test cases with AI. Without it, use templates or write
  test cases yourself. Install it, then run `ollama pull qwen3.5:4b` (about 3 GB;
  set `OLLAMA_MODELS` first to store models on another drive)
- k6 2.x, only for performance tests. On Windows, run `winget install GrafanaLabs.k6`
  or unpack a [release](https://github.com/grafana/k6/releases) and set `K6_PATH`
  in `.env`. VerityQA never uses k6 Cloud

## Quick start

Install each package independently:

```powershell
npm run install:all
```

Create a local environment file, then replace the placeholder database
password and set `JWT_SECRET` to a random value of at least 32 characters (the
server refuses to start without one):

```powershell
Copy-Item .env.example .env
```

On macOS or Linux use `cp .env.example .env`. Never commit `.env`.

Start PostgreSQL and Redis, apply the migrations, optionally create the first
admin account, then run the applications in three terminals:

```powershell
npm run db:up
npm --prefix server run browser:install
npm --prefix server run migration:run
npm --prefix server run seed:admin
npm run dev:server
```

`seed:admin` reads `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` and `ADMIN_SEED_NAME`
from `.env` (see `.env.example`); nothing is hard-coded.

```powershell
npm run dev:worker
```

```powershell
npm run dev:client
```

The worker crawls websites, runs tests, generates load and uses the AI model. Without it, the rest
of the app works and those jobs wait in the queue. `browser:install` downloads the headless Chromium it uses
(about 300 MB); run it again after updating Playwright. If PostgreSQL is already
installed on your computer, start only Redis with `docker compose up -d redis`.

Open `http://localhost:5173`. The client proxies `/api` requests to
`http://localhost:3000/api`. `GET /api/health/db` reports database readiness.

If host port `5432` or `6379` is already in use, change `POSTGRES_PORT` or
`REDIS_PORT` in `.env` before starting the containers.

## Root commands

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install client and server dependencies |
| `npm run dev:client` | Start the Vite development server |
| `npm run dev:server` | Start the NestJS development server |
| `npm run dev:worker` | Start the background worker |
| `npm run build` | Build the client and server |
| `npm run lint` | Lint both packages |
| `npm run typecheck` | Type-check both packages |
| `npm test` | Run server unit tests |
| `npm run test:e2e` | Run server e2e tests |
| `npm run db:up` | Start PostgreSQL and Redis containers |
| `npm run db:down` | Stop local containers |

Package-specific commands and configuration are documented in
`client/README.md` and `server/README.md`.

## Configuration

The root `.env` is read by the NestJS server and Vite (only `VITE_` variables
reach the browser). `.env.example` documents every variable used or reserved by
the foundation. The server loads `server/.env` first and then the root `.env`.

Current foundation variables:

- `PORT` - API port, default `3000`.
- `CLIENT_ORIGIN` - comma-separated CORS allowlist, default
  `http://localhost:5173`.
- `VITE_API_BASE_URL` - optional absolute API URL for the client. Leave empty
  to use the development proxy.

Compose reads `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`,
`POSTGRES_PORT` and `REDIS_PORT`. The API and worker read `REDIS_HOST`,
`REDIS_PORT` and the optional `REDIS_PASSWORD`. They also read
`OLLAMA_BASE_URL` and `OLLAMA_MODEL`. Do not store real secrets in tracked files.

## API overview

See `docs/API.md` for request and response details.

- Auth: `POST /api/auth/register` (always creates a `DEVELOPER`),
  `POST /api/auth/login`, `POST /api/auth/logout` (stateless: tokens stay valid
  until they expire), `GET /api/users/me`.
- Projects: `POST`, `GET`, `GET /:id`, `PATCH /:id`, `DELETE /:id` (archives)
  under `/api/projects`. Developers see only their own projects; admins see all.
- Admin: `users`, `projects`, `summary`, `system` and `audit-logs` under
  `/api/admin`.
- Health: `GET /api`, `GET /api/health/db`.
- Connections: CRUD under `/api/projects/:id/connections`, with nested
  `/environments`.
- API imports: `POST /api/projects/:id/api-imports` (file upload),
  `GET /api/projects/:id/api-endpoints`.
- Discovery: `POST` and `GET /api/projects/:id/discovery-runs`,
  `POST …/:runId/cancel`, `GET /api/projects/:id/discovered-pages`.
- Requirements: CRUD under `/api/projects/:id/requirements`,
  `POST …/:requirementId/approve`, `GET /api/projects/:id/modules`.

Set `CREDENTIALS_ENCRYPTION_KEY` in `.env` to store test accounts;
`.env.example` shows how to generate it. VerityQA refuses `localhost` and private
addresses as targets.

Set `JWT_SECRET` (32+ characters) and `JWT_EXPIRES_IN` in `.env`. Do not commit
secrets.

## Testing and CI

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and
`npm run build` before opening a pull request.

The e2e tests run with `NODE_ENV=test` and connect only to `DATABASE_TEST_NAME`
(default `verityqa_test`), never to the development database, and they empty
that test database after each suite. They need Redis and the crawler's browser,
and crawl a small site that they start themselves. Create the database once and
migrate it:

```powershell
$env:NODE_ENV='test'; npm --prefix server run migration:run; Remove-Item Env:NODE_ENV
```

CI runs the server job (lint, typecheck, build, unit tests, migrations, e2e
against disposable PostgreSQL and Redis services) and the client job (lint, typecheck,
build) on every pull request and on pushes to `main` and `feature/**`.

The Postman collection in `postman/` currently contains a foundation health
check. It grows to the required end-to-end suite as modules are delivered.

## Repository layout

```text
client/                 React frontend
server/                 NestJS API
local-agent/            Placeholder for the later localhost runner
postman/                Postman collection
docs/                   Specification, plan, architecture and API notes
.github/workflows/      Continuous integration
docker-compose.yml      Local PostgreSQL and Redis
.env.example            Environment template
AGENTS.md               Engineering rules for contributors and AI tools
```

## Documentation

- `docs/PROJECT_SPEC.md` - source-of-truth product specification
- `docs/IMPLEMENTATION_PLAN.md` - phased delivery plan and acceptance gates
- `docs/architecture.md` - current architecture
- `docs/API.md` - API conventions and endpoints
- `CONTRIBUTING.md` - ownership, workflow and commit conventions
