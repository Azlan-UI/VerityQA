# VerityQA

VerityQA is a developer-focused, AI-assisted software testing and
quality-assurance platform. All planned phases (0–13) are implemented:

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

![The report of the demo project](docs/screenshots/report.png)

More [screenshots](docs/screenshots) and a
[demonstration walkthrough](docs/DEMO.md) are in `docs/`. Testing applications on
your own `localhost` (`local-agent/`) is planned for later.

## Stack

- Client: React, TypeScript, Vite, React Router and Context API.
- Server: Node.js, NestJS, TypeORM, PostgreSQL.
- Jobs: BullMQ with Redis.
- Discovery and execution: Crawlee, Playwright, a controlled HTTP runner and
  axe-core. Newman is used only for the project's own Postman suite.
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

1. Install both packages and the crawler's browser (about 300 MB):

   ```powershell
   npm run install:all
   npm --prefix server run browser:install
   ```

2. Create the environment file. On macOS or Linux use `cp`. Never commit `.env`.

   ```powershell
   Copy-Item .env.example .env
   ```

   Then set these values in it:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_PASSWORD`, `POSTGRES_PASSWORD` | The same new password |
   | `JWT_SECRET` | At least 32 random characters; the server does not start without it |
   | `CREDENTIALS_ENCRYPTION_KEY` | 32 random bytes in base64; needed to store test accounts |
   | `DEMO_PASSWORD` | Your password for the demo accounts; needed for the demo |
   | `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | Your own administrator; optional |

   This prints a value that suits both `JWT_SECRET` and
   `CREDENTIALS_ENCRYPTION_KEY`. Run it once for each:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. Start PostgreSQL and Redis, then create the tables. If PostgreSQL is already
   installed on your computer, start only Redis with `docker compose up -d redis`.

   ```powershell
   npm run db:up
   npm --prefix server run migration:run
   ```

4. Start the demo, or the application itself (below), and open
   `http://localhost:5173`.

If port `5432` is in use, change `POSTGRES_PORT` and `DATABASE_PORT` in `.env` to
the same free port. For `6379`, change `REDIS_PORT`.

### Demo

VerityQA refuses to test `localhost`, so the demo brings its own small web shop.
It runs the API, the worker and the shop together. Use three terminals, and wait
for "Demo shop" in the first one:

```powershell
npm run demo
```

```powershell
npm run dev:client
```

```powershell
npm run demo:seed
```

`demo:seed` creates two accounts and a project with discovered pages, test cases, a
test run and a load test. It takes about a minute. Without k6, only the load test
is missing. Sign in with your `DEMO_PASSWORD`:

| Account | Role |
| --- | --- |
| `developer@demo.verityqa.test` | `DEVELOPER` |
| `admin@demo.verityqa.test` | `ADMIN` |

[docs/DEMO.md](docs/DEMO.md) has the walkthrough. Stop the demo before you start
the application itself, because both use port 3000 and the same job queue.

### The application itself

Use this to test real websites and APIs that you are authorized to test. Three
terminals:

```powershell
npm run dev:server
```

```powershell
npm run dev:worker
```

```powershell
npm run dev:client
```

The worker crawls websites, runs tests, generates load and uses the AI model.
Without it, the rest of the app works and those jobs wait in the queue.
`npm --prefix server run seed:admin` creates the administrator from `.env`. Anyone
who registers becomes a `DEVELOPER`.

## Root commands

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install client and server dependencies |
| `npm run dev:client` | Start the Vite development server |
| `npm run dev:server` | Start the NestJS development server |
| `npm run dev:worker` | Start the background worker |
| `npm run demo` | Start the API, the worker and the demo shop |
| `npm run demo:seed` | Fill the running demo with accounts and a project |
| `npm run build` | Build the client and server |
| `npm run lint` | Lint both packages |
| `npm run typecheck` | Type-check both packages |
| `npm test` | Run server unit tests |
| `npm run test:e2e` | Run server e2e tests |
| `npm run test:postman` | Run the Postman suite against the running demo |
| `npm run db:up` | Start PostgreSQL and Redis containers |
| `npm run db:down` | Stop local containers |

Package-specific commands and configuration are documented in
`client/README.md` and `server/README.md`.

## Configuration

The API, the worker and Compose read the root `.env`; `.env.example` describes
every variable. The server reads `server/.env` first, if there is one. The client
needs no configuration; see `client/README.md`.

Compose reads `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`,
`POSTGRES_PORT` and `REDIS_PORT`. The API and worker read `REDIS_HOST`,
`REDIS_PORT` and the optional `REDIS_PASSWORD`. They also read
`OLLAMA_BASE_URL` and `OLLAMA_MODEL`. Do not store real secrets in tracked files.

## API overview

`docs/API.md` describes every route under `/api`: authentication, projects,
connections, API imports, discovery, requirements, test cases, test runs,
performance runs, reports and administration.

VerityQA refuses `localhost` and private addresses as targets. Performance tests
also need proof that you control the target.

## Testing and CI

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and
`npm run build` before opening a pull request.

The e2e tests run with `NODE_ENV=test` and connect only to `DATABASE_TEST_NAME`
(default `verityqa_test`), never to the development database, and they empty
that test database after each suite. They need Redis and the crawler's browser,
and crawl a small site that they start themselves. Create the database once (the
first command is for the Compose container) and migrate it:

```powershell
docker compose exec postgres createdb -U verityqa verityqa_test
```

```powershell
$env:NODE_ENV='test'; npm --prefix server run migration:run; Remove-Item Env:NODE_ENV
```

CI runs the server job (lint, typecheck, build, unit tests, migrations, e2e
against disposable PostgreSQL and Redis services, then the demo and the Postman suite) and the client job (lint, typecheck,
build) on every pull request and on pushes to `main` and `feature/**`.

The Postman collection in `postman/` covers the 13 cases of `docs/PROJECT_SPEC.md`
§16.1, from registration to the audit log. See `postman/README.md`.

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

- `docs/DEMO.md` - demonstration walkthrough and acceptance checklist
- `docs/PROJECT_SPEC.md` - source-of-truth product specification
- `docs/IMPLEMENTATION_PLAN.md` - phased delivery plan and acceptance gates
- `docs/architecture.md` - current architecture
- `docs/API.md` - API conventions and endpoints
- `docs/ERD.md` - database entities and relations
- `CONTRIBUTING.md` - ownership, workflow and commit conventions
