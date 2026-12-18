# VerityQA

VerityQA is a developer-focused, AI-assisted software testing and
quality-assurance platform. This repository currently contains the Phase 0
application foundation: a React shell, a NestJS API shell, local PostgreSQL and
Redis definitions, environment templates, CI and placeholder documentation.

No authentication, projects, discovery, AI planning, test execution or reports
are implemented yet. Those modules follow the approved phases in
`docs/IMPLEMENTATION_PLAN.md`.

## Stack

- Client: React, TypeScript, Vite, React Router and Context API.
- Server: Node.js, NestJS, TypeORM (from Phase 1), PostgreSQL.
- Jobs: BullMQ with Redis (from the jobs phase).
- Discovery and execution: Crawlee, Playwright, Newman, a controlled HTTP runner
  and axe-core.
- Performance and load testing: k6, self-hosted, against verified targets only
  (performance phase).
- Local AI: Ollama with `qwen3.5:4b` (later phases; never a startup
  dependency).
- Quality: Jest, Supertest, Postman, GitHub Actions.

The runtime must not depend on paid AI or paid testing services. See
`AGENTS.md` and `docs/PROJECT_SPEC.md` for the complete constraints.

## Prerequisites

- Node.js 20.19 or newer (Node 24 recommended)
- npm 10 or newer
- Docker with Compose v2 for local PostgreSQL and Redis
- Ollama only when a later AI phase requires it

## Quick start

Install each package independently:

```powershell
npm run install:all
```

Create a local environment file and replace the placeholder database password:

```powershell
Copy-Item .env.example .env
```

On macOS or Linux use `cp .env.example .env`. Never commit `.env`.

Start PostgreSQL and Redis, then run the applications in two terminals:

```powershell
npm run db:up
npm run dev:server
```

```powershell
npm run dev:client
```

Open `http://localhost:5173`. The client proxies `/api` requests to
`http://localhost:3000/api`. The foundation endpoint is `GET /api`.

If host port `5432` or `6379` is already in use, change `POSTGRES_PORT` or
`REDIS_PORT` in `.env` before starting the containers. The server is not
connected to either service yet; those integrations arrive in later phases.

## Root commands

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install client and server dependencies |
| `npm run dev:client` | Start the Vite development server |
| `npm run dev:server` | Start the NestJS development server |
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
`POSTGRES_PORT`, `REDIS_PORT` and the optional `REDIS_HOST`. Ollama variables are
reserved for later phases. Do not store real secrets in tracked files.

## Authentication (Phase 2 slice)

- `POST /api/auth/register` - public registration; creates `DEVELOPER` only (client role ignored).
- `POST /api/auth/login` - returns JWT access token.
- `POST /api/auth/logout` - stateless; client discards token. **JWTs are not revoked server-side until expiration** in this phase.
- `GET /api/users/me` - protected; requires `Authorization: Bearer <token>`.
- `GET /api/admin/ping` - ADMIN-only verification endpoint.

Set `JWT_SECRET` and `JWT_EXPIRES_IN` in `.env`. Do not commit secrets.

## Testing and CI

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and
`npm run build` before opening a pull request. For auth e2e tests, a reachable PostgreSQL DB and JWT env vars are required.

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
- `docs/architecture.md` - current foundation architecture
- `docs/API.md` - current API conventions and endpoint
- `CONTRIBUTING.md` - ownership, workflow and commit conventions
