# Demonstration

Set up the project and start the demo as described in the root `README.md`. Allow ten
minutes for the walkthrough. It follows `docs/PROJECT_SPEC.md` §17.4.

`npm run demo:seed` prepares a finished project called **Demo shop**. Use it as a
fallback and to show results. Create the project below live.

## Before you start

- The demo, the client, PostgreSQL and Redis run. In **Administration** every
  service shows "Running".
- To draft with AI, start Ollama and draft once beforehand: the first answer takes
  over a minute longer while the model loads. Without Ollama, use templates.
- For the load test, k6 is installed.

## Walkthrough

| # | Do | Point out |
| --- | --- | --- |
| 1 | Sign in as `developer@demo.verityqa.test`. | The dashboard shows the state of each project. |
| 2 | **Projects > New project**. Open it. | Other developers cannot see it. |
| 3 | **Connections > New connection**: type Website and API, allowed host `demo-shop.test`. Add a Staging environment with the base URL `http://demo-shop.test`. Then **Add account**: `shopper@demo-shop.test`, `Demo-shopper-1`. | Private addresses are refused. The account is stored encrypted and never shown again. |
| 4 | **Discovery > Start discovery**. | Pages, forms and API calls; `/cart` needs a sign-in. Nothing on the site is changed. |
| 5 | **API endpoints > Import file**: `server/demo/demo-shop.postman_collection.json`. | One request is skipped because it belongs to another host. |
| 6 | **Requirements > New requirement**: "Test whether users can sign in and add products to their cart." Select only Authentication. | Shopping Cart is suggested, with the reason. The scope cannot be approved before you decide. |
| 7 | Add Shopping Cart, approve the scope, then **Draft with AI** or **Use templates**. | Drafts cannot run. |
| 8 | Open a draft, edit it and approve it. Also write an API test by hand: `GET /api/products`, status is `200`. | Every edit needs a new approval. |
| 9 | **Test runs > Run tests**. | Steps, checks and screenshots. The sample project's run has two failures, because the shop has two bugs on purpose. |
| 10 | **Connections > Verify ownership**. Save the file as `server/demo/ownership/verityqa.txt`, then **Check now**. | Nobody can send load to a site they do not control. |
| 11 | **Performance > New performance test**: Capacity test, 50 users, 60 seconds, `GET /api/search`. | The shop handles about 25 searches a second, so response times rise and the pass mark is missed at about 50 users. |
| 12 | Open the **Report** of Demo shop. | CSV and PDF export, history, comparison. |
| 13 | Open `http://localhost:5173/admin` as the developer, then sign in as `admin@demo.verityqa.test`. | The developer sees "Page not found", and the API answers 403. The administrator sees the audit log. |
| 14 | Run the Postman suite (`postman/README.md`) and open the [CI runs](https://github.com/Azlan-UI/VerityQA/actions). | The 13 cases of the specification. |

The ownership file holds one token, so verifying a new project replaces the sample
project's token. Only new load tests of the sample project are affected.

## Acceptance checklist

The criteria of `docs/PROJECT_SPEC.md` §17.3 and where to see each one.

| Criterion | Evidence |
| --- | --- |
| Register, sign in, protected dashboard | Step 1; Postman 1–4; `auth.e2e-spec.ts` |
| Roles enforced by guards | Step 13; Postman 5 and 13; `admin.e2e-spec.ts` |
| Manage a project and register a target | Steps 2–3; Postman 6–9, 11; `projects`, `connections` e2e |
| Discovery saves pages and controls | Step 4; Postman 9; `discovery.e2e-spec.ts` |
| Import a Postman collection | Step 5; `api-imports.e2e-spec.ts` |
| Test plan from a local model, or by hand | Steps 7–8; `test-cases.e2e-spec.ts` |
| Choose modules and types, see inferred modules, approve | Step 6; `requirements.e2e-spec.ts` |
| A browser test and an API test with stored results | Step 9; Postman 10; `test-runs.e2e-spec.ts` |
| Bounded k6 test against a verified target | Steps 10–11; `performance.e2e-spec.ts` |
| Status, outcome and evidence | Steps 9 and 12; `reports.e2e-spec.ts` |
| Audit events for successful changes only | Step 13; Postman 11–13; `audit.e2e-spec.ts` |
| 10+ Postman tests, CI build and checks | Step 14; `.github/workflows/ci.yml` |
| Setup, `.env.example`, migrations, seeds, demo accounts | Root `README.md` |

## Screenshots

| | |
| --- | --- |
| ![Dashboard](screenshots/dashboard.png) | ![Discovered pages](screenshots/discovery.png) |
| ![A requirement with suggested modules](screenshots/requirement.png) | ![Test cases](screenshots/test-cases.png) |
| ![A test run with two failures](screenshots/test-run.png) | ![A capacity test](screenshots/performance.png) |
| ![Administration](screenshots/administration.png) | ![Audit log](screenshots/audit-log.png) |
| ![On a phone](screenshots/phone.png) | ![Report](screenshots/report.png) |
