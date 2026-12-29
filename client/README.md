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
npm test
npm run preview
```

The development server runs at `http://localhost:5173`. Requests to `/api` are
proxied to the NestJS server at `http://localhost:3000`.

## Browser tests

`npm test` builds the client and walks through it in Chromium with Playwright: from the first
sign-in over a connection, discovery and an approved test to the report. The first time, run
`npx playwright install chromium`.

The API is played by `e2e/fakeApi.ts`, so neither the server nor a database is needed. It uses
the types of `src/types/api.ts`, but it is not the server: the real API has its own tests in
`server/` and `postman/`. A test also fails if the page logs an error.

## Configuration

No configuration is needed for local development. To use an API on another
address, create `client/.env` (ignored by Git) with:

- `VITE_API_BASE_URL` - full API base URL, for example
  `http://localhost:3000/api`. Without it, the client calls `/api` on its own
  address. It must belong to the same site (such as `api.example.com` for
  `www.example.com`), because the session cookie is not sent to other sites.

The server's root `.env` is not read here: its `NODE_ENV=development` would turn
production builds into development builds, and its secrets have no place in a
browser. Only variables that start with `VITE_` reach the browser. Never put
secrets in them.

## Structure

- `src/app` - routes. Each page is downloaded when it is first opened.
- `src/features` - one folder per part of the product, with its pages and dialogs.
- `src/features/public` - what visitors see without an account: the landing page (`/` for whoever
  is not signed in) and `/sample-report`. The sample uses the components of the real report with
  the made-up data in `sampleReport.ts`.
- `src/components` - the layout, charts and parts that several features share.
- `src/context`, `src/hooks`, `src/lib` - the signed-in user, data loading and the
  API client.

The card that chats and social networks show for a link is described in `index.html`, with
`public/share.jpg` as its picture. Both name the address of the live site, so change them if
it moves.

## Behaviour that all pages share

- The session is in a cookie that scripts cannot read. The client only remembers that
  somebody signed in.
- Each `POST` has an `Idempotency-Key`, so it is sent once more after a lost connection
  without being done twice.
- `Loading` shows the shape of what is coming, and `SearchField` searches when typing
  pauses.
- `CaseTrail` on the overview of a project shows how far it has come and what to do next.
  `progress.ts` works this out from the existing lists; it stores nothing. `CaseThread` shows
  the same in one line above every other page of the project, and the dashboard shows it for
  the project that was opened last in this browser. Both load again after every change
  (`DATA_CHANGED`) and every few seconds while something runs.
- `useFilters` keeps the search, filters and page number of a list in the address, so that the
  Back button and a copied address show the same list.
- "Compact view" in the user menu puts the rows of lists closer together (`lib/density.ts` and
  `data-density` in `index.css`). The browser remembers it.
- `Toast` says that something worked, without moving the page. Errors stay on the page.
- `PageHeader` also names the browser tab.
- Pages further along the way (`travel.ts`) arrive from the right, earlier ones from the
  left, so every link inside the app has `viewTransition`. Motion is in `motion.css` and in the styles of the public pages. It stops with the system's "reduce
  motion" setting.
- What leaves at the top while scrolling shrinks (`recede` in `motion.css`). It is CSS only;
  browsers without scroll-driven animations just scroll.

## Gateway

`Dockerfile` builds the client into a Caddy image, which also balances the load between the
copies of the API. `npm run deploy` in the root folder uses it.
