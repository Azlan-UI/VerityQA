# VerityQA

VerityQA is a developer-focused, AI-assisted software testing and
quality-assurance platform. All planned phases (0–13) are implemented:

- **Foundation:** React + TypeScript client, NestJS API, PostgreSQL through
  TypeORM migrations, Docker Compose, CI.
- **Authentication:** registration, login, JWT access tokens, `ADMIN` and
  `DEVELOPER` roles enforced by global guards.
- **Projects:** owner-scoped create, list/search, view, edit, archive and
  delete, in the API and the UI.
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
- **Administration:** administrators can disable accounts one by one or by role,
  delete disabled accounts, archive projects, review the audit log, and see
  whether Redis, the worker and the AI model run. They cannot open or test
  someone else's project, or see the passwords of test accounts.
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

> **New here?** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) explains step by step how to run
> VerityQA on your own computer, how group members connect their computer to the online
> version, and how to put it online for free.

## Prerequisites

- Node.js 24.9 or newer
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

### Google sign-in and confirmation codes

Both are optional, free of charge, and set in `.env`; restart the server afterwards.

- **"Continue with Google":** create an OAuth client of the type "Web application" in the
  [Google Cloud console](https://console.cloud.google.com/auth/clients). Add
  `http://localhost:5173/login`, and `/login` of every other address of the site, as
  authorized redirect URIs. Put the client ID in `GOOGLE_CLIENT_ID`. The secret is not used.
- **A code that confirms new email addresses:** fill in `SMTP_HOST`, `SMTP_USER` and
  `SMTP_PASSWORD`. A Gmail account works with an
  [app password](https://myaccount.google.com/apppasswords).

### Online for free

`vercel.json` puts the website and the API on Vercel. The database is on Neon, the job queue
on Aiven and the evidence files on Backblaze B2. The worker runs on a team member's computer
with `npm run online:worker`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Deployment with Docker

This runs the built client, two copies of the API behind a load balancer, the
worker, PostgreSQL, Redis and a daily backup. It has its own database, apart from
the development one. It needs `POSTGRES_PASSWORD`, `JWT_SECRET` and
`CREDENTIALS_ENCRYPTION_KEY` in `.env`.

```powershell
npm run deploy
```

Open `http://localhost:8080`. The command saves the database, runs the migrations and
starts the new version. If it is not healthy within two minutes, the command goes back to the
version before it. The database is not taken back, so a migration must also work with
the previous version.

| Setting | Effect |
| --- | --- |
| `API_REPLICAS`, `WORKER_REPLICAS` | Number of copies. Copies keep nothing in memory that another copy needs. All copies on one computer share the evidence folder; several computers would need shared storage. |
| `SITE_ADDRESS`, `PROD_CLIENT_ORIGIN` | A public address, such as `qa.example.com` and `https://qa.example.com`. The gateway then needs the ports 80 and 443 in `docker-compose.prod.yml`. |
| `PROD_OTEL_ENDPOINT` | `http://jaeger:4318` with `docker compose -f docker-compose.prod.yml --profile tracing up -d jaeger` shows traces at `http://localhost:16686`. |

The session cookie needs HTTPS, except on `localhost`. Backups are in `backups/` on the
same disk; copy them somewhere else as well.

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
| `npm run db:backup` | Save the database in `backups/` |
| `npm run db:backup:check` | Restore the newest copy into a temporary database, to prove that it works |
| `npm run db:restore -- <file>` | Put a copy back |
| `npm run online:check` | Test the settings in `.env.online` and the programs of this computer |
| `npm run online:worker` | Run the worker of the online version |
| `npm run online:backup` | Save the online database in `backups/online/` |
| `npm run online:admin` | Create the online administrator from `.env` |
| `npm run online:move -- --yes` | Copy this computer's data to an empty online version |
| `npm run deploy` | Build and start the Docker deployment |
| `npm run deploy:rollback` | Start the version before the current one |
| `npm run deploy:down` | Stop the deployment and keep its data |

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
against disposable PostgreSQL and Redis services, then the demo and the Postman suite),
the client job (lint, typecheck, build) and the deployment job (builds the images, starts
them, stops one copy of the API and checks that a broken version is rolled back) on every pull request and on pushes to `main` and `feature/**`.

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
docker-compose.prod.yml Deployment with a load balancer and backups
vercel.json             Free online version, without the worker
scripts/                Backup and deployment
.env.example            Environment template
.env.online.example     Settings of a worker for the online version
AGENTS.md               Engineering rules for contributors and AI tools
```

## Documentation

- `docs/DEPLOYMENT.md` - running it locally, as a worker and online, step by step
- `docs/DEMO.md` - demonstration walkthrough and acceptance checklist
- `docs/PROJECT_SPEC.md` - source-of-truth product specification
- `docs/IMPLEMENTATION_PLAN.md` - phased delivery plan and acceptance gates
- `docs/architecture.md` - current architecture
- `docs/API.md` - API conventions and endpoints
- `docs/ERD.md` - database entities and relations
- `CONTRIBUTING.md` - ownership, workflow and commit conventions
