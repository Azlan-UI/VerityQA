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

No configuration is needed for local development. To use an API on another
address, create `client/.env` (ignored by Git) with:

- `VITE_API_BASE_URL` - full API base URL, for example
  `http://localhost:3000/api`. Without it, the client calls `/api` on its own
  address.

The server's root `.env` is not read here: its `NODE_ENV=development` would turn
production builds into development builds, and its secrets have no place in a
browser. Only variables that start with `VITE_` reach the browser. Never put
secrets in them.

## Structure

- `src/app` - routes. Each page is downloaded when it is first opened.
- `src/features` - one folder per part of the product, with its pages and dialogs.
- `src/components` - the layout, charts and parts that several features share.
- `src/context`, `src/hooks`, `src/lib` - the signed-in user, data loading and the
  API client.
