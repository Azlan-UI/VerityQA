# VerityQA Server

NestJS API and background worker for VerityQA. See `docs/API.md` for the routes and
`docs/architecture.md` for how the two processes work together.

## Commands

Run these from `server/`:

```powershell
npm ci
npm run start:dev
npm run start:worker:dev
npm run browser:install
npm run demo
npm run demo:seed
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

The API listens on `http://localhost:3000` by default. All routes use the
global `/api` prefix.

## Demo

`demo/start.ts` runs the API, the worker and `demo/shop.ts`, a small web shop, in one
process. VerityQA refuses targets on this computer, and the API and worker have no
setting to allow them. The demo replaces name lookup and connections for one
reserved name, `demo-shop.test`, which leads to the shop. Every other target is
checked as usual. The demo is not part of the build and refuses `NODE_ENV=production`.

`npm run demo:shop` starts only the shop, as a public website for the online version. The
text in `SHOP_OWNERSHIP_TOKEN` is its ownership file.

The shop has two bugs on purpose: the cart's total ignores the quantity, and a field
on the help page has no label. Its search handles about 25 requests a second.

## Configuration

The server loads environment variables from `server/.env` and then the
repository root `.env`. Copy the root `.env.example` to `.env` before running.

Relevant foundation variables:

- `PORT` - API port, default `3000`.
- `CLIENT_ORIGIN` - comma-separated CORS allowlist, default
  `http://localhost:5173`.

The root `.env.example` documents the database, Redis and authentication settings.
`OLLAMA_BASE_URL` and `OLLAMA_MODEL` choose the local AI server and model. The
tests use a stand-in server, so they never need Ollama. Never commit a populated `.env`.

`K6_PATH` is the k6 program that the worker uses for performance tests, by default
the one on the `PATH`. Without k6, the e2e tests that need it are skipped, except in
CI.

`ARTIFACTS_DIR` is the private folder for test evidence, `server/artifacts` by
default. The API and the worker must use the same one. On different computers they use a
private bucket instead (`S3_BUCKET` and the other `S3_` settings), and `AI_ON_WORKER=true`
makes the worker report whether its Ollama is ready. See `docs/DEPLOYMENT.md`.
