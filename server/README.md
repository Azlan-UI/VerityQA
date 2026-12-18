# VerityQA Server

NestJS API for VerityQA. The current foundation exposes only API metadata at
`GET /api`; business modules are added in later phases.

## Commands

Run these from `server/`:

```powershell
npm install
npm run start:dev
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

The API listens on `http://localhost:3000` by default. All routes use the
global `/api` prefix.

## Configuration

The server loads environment variables from `server/.env` and then the
repository root `.env`. Copy the root `.env.example` to `.env` before running.

Relevant foundation variables:

- `PORT` - API port, default `3000`.
- `CLIENT_ORIGIN` - comma-separated CORS allowlist, default
  `http://localhost:5173`.

Database, Redis, authentication and Ollama settings are reserved for the phases
that introduce those integrations. Never commit a populated `.env`.
