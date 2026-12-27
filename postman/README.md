# Postman

`VerityQA.postman_collection.json` tests the API from registration to the audit log.
Requests that start with a number are the cases of `docs/PROJECT_SPEC.md` §16.1.

| Folder | Covers |
| --- | --- |
| Foundation | API metadata and database readiness |
| Authentication | Cases 1–4: register, duplicate email, sign in, missing and invalid token |
| Projects | Cases 6–8, 11, 12: create, invalid data, another user's project, update |
| Connection and discovery | Case 9: connect, refuse a private address, discover pages |
| Test case to result | Case 10: write, review, run, read the result and the report |
| Administration | Cases 5, 13: roles, and an audit log without refused attempts |
| Clean up | Archives the project, then deletes it for good |

## Run

Start the demo and create its accounts first (see the root `README.md`). Then, from
the repository root and with your `DEMO_PASSWORD`:

```powershell
npm run test:postman -- --env-var adminEmail=admin@demo.verityqa.test --env-var adminPassword=YOUR_DEMO_PASSWORD
```

This downloads Newman the first time. CI runs the same command on every pull request.

In the Postman app, import the collection, set `adminEmail` and `adminPassword` in
an environment of your own, and run the whole collection in order: later requests
use IDs from earlier ones. Never commit a password.

Every run creates two accounts with new names and deletes its project again, so it can be
repeated. `targetHost` and `targetPath` choose what is tested; by default the demo
shop.

The collection sends the token of each account itself and ignores the session cookie that
browsers use. Otherwise a request without a token would still be signed in.
