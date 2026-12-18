# VerityQA Client

React frontend for VerityQA, built with Vite, TypeScript and React Router.

## Commands

Run these from `client/`:

```powershell
npm install
npm run dev
npm run typecheck
npm run build
npm run lint
npm run preview
```

The development server runs at `http://localhost:5173`. Requests to `/api` are
proxied to the NestJS server at `http://localhost:3000`.

## Configuration

The client reads Vite variables from the repository root `.env` file
(`envDir` is set to `..`). Copy the root `.env.example` to `.env` and adjust:

- `VITE_API_BASE_URL` - full API base URL, for example
  `http://localhost:3000/api`. Leave it empty to use the development proxy.

Only variables prefixed with `VITE_` are exposed to browser code. Never place
secrets in `VITE_` variables.

## Scope

This package currently contains the application shell, routing and a foundation
status screen only. Authentication, projects and testing features are
implemented in later phases.
