# Running VerityQA: step by step

Everything here is free of charge and needs no bank card. Pick what you want to do:

| I want to | Go to |
| --- | --- |
| Run VerityQA on my own computer | [Part 1](#part-1-run-it-on-your-own-computer) |
| Help the team's online VerityQA run tests | [Part 2](#part-2-run-the-worker-for-the-online-version) |
| Put my own copy online | [Part 3](#part-3-put-it-online) |
| Run everything on one server with Docker | "Deployment with Docker" in [README.md](../README.md) |

The commands are for PowerShell on Windows. On macOS and Linux, use `cp` instead of
`Copy-Item`; the `npm` commands are the same.

## How the online version works

```text
Browser --> Website (Vercel) --/api--> API (Vercel) --> Database (Neon)
                                        |   |
                                        |   +--------> Evidence files (Backblaze B2)
                                        v                  ^
                                   Job queue (Aiven)       |
                                        ^                  |
                                        +--- Worker on a team member's computer
                                             Chromium, k6 and Ollama
```

No free host without a card has enough memory for a browser, load tests and an AI model.
So that part, the **worker**, runs on a computer of the team.

| Always online | Only while a worker runs |
| --- | --- |
| Website, sign-in, accounts, projects, connections, API import, requirements, template test cases, results, screenshots, reports, administration | Discovery, test runs, performance tests, AI drafts and AI explanations |

Nothing is lost while no worker runs: jobs wait and start when one connects. Only
AI drafting has to be started again, because the button is off without an AI model.

## Part 1: Run it on your own computer

### 1. Install the programs

| Program | Needed for | Windows command |
| --- | --- | --- |
| [Git](https://git-scm.com/downloads) | Downloading the project | `winget install Git.Git` |
| [Node.js](https://nodejs.org/en/download) 24, at least 24.9 | Everything | `winget install OpenJS.NodeJS.24` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Database and job queue | `winget install Docker.DockerDesktop` |
| [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) | Performance tests, optional | `winget install GrafanaLabs.k6` |
| [Ollama](https://ollama.com/download) | AI drafts and explanations, optional | `winget install Ollama.Ollama` |

Close and open the terminal afterwards. Check with `node -v`: it must show v24.9 or higher.
Start Docker Desktop and wait until it says that it is running.

### 2. Download the project

```powershell
git clone https://github.com/Azlan-UI/VerityQA.git
cd VerityQA
npm run install:all
npm --prefix server run browser:install
```

For AI, also download the model (about 3 GB):

```powershell
ollama pull qwen3.5:4b
```

### 3. Create the settings

```powershell
Copy-Item .env.example .env
```

Open `.env` in an editor and fill in:

| Setting | Value |
| --- | --- |
| `DATABASE_PASSWORD` and `POSTGRES_PASSWORD` | The same new password in both |
| `JWT_SECRET` | The output of the command below |
| `CREDENTIALS_ENCRYPTION_KEY` | The output of the command below, run a second time |
| `DEMO_PASSWORD` | A password for the demo accounts, with letters and numbers |

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 4. Start it

```powershell
npm run db:up
npm --prefix server run migration:run
```

Then use three terminals. In the first one, wait for "Demo shop":

```powershell
npm run demo
```

```powershell
npm run dev:client
```

```powershell
npm run demo:seed
```

Open `http://localhost:5173` and sign in as `developer@demo.verityqa.test` with your
`DEMO_PASSWORD`. [DEMO.md](DEMO.md) shows what to try. Next time, only `npm run demo` and
`npm run dev:client` are needed. `Ctrl+C` stops them.

## Part 2: Run the worker for the online version

For group members. Any member's computer can do this, and one is enough. If two run, they
share the work. Use at most two at a time: the free job queue has few connections.

**Only do this for a team you belong to.** The settings give full access to the online
database. The team must send them privately, never through GitHub or a group chat.

1. Do steps 1 and 2 of [Part 1](#part-1-run-it-on-your-own-computer). Docker is not needed
   here, but k6, Ollama and the AI model are: a worker takes every kind of job.
2. Create the settings file and fill in the values that the team gave you:

   ```powershell
   Copy-Item .env.online.example .env.online
   ```

3. Check that everything can be reached:

   ```powershell
   npm run online:check
   ```

   Every line must start with `ok`. The others say what to fix.
4. Start the worker, and keep the window open:

   ```powershell
   npm run online:worker
   ```

It is ready at "VerityQA worker is waiting for jobs". In the online VerityQA, an
administrator sees **Worker: Running** under **Administration**. `Ctrl+C` stops it, and an
unfinished discovery or test run continues with the next worker. The computer must not go to sleep.

After others changed the project, update it first:

```powershell
git pull
npm run install:all
```

## Part 3: Put it online

One person does this once. It takes about half an hour.

### 1. Copy the project on GitHub

Members of this team use this repository. Everybody else opens
[the repository](https://github.com/Azlan-UI/VerityQA), chooses **Fork**, and uses the copy.

### 2. Database: Neon

1. Sign up at [neon.com](https://neon.com), for example with GitHub.
2. Create a project: PostgreSQL **18**, region **AWS Asia Pacific (Singapore)**.
3. Choose **Connect**, switch **Connection pooling off**, and copy the address. It starts
   with `postgresql://`, and its host must not contain `-pooler`. This is `DATABASE_URL`.

### 3. Evidence files: Backblaze B2

1. Sign up at [backblaze.com](https://www.backblaze.com/sign-up/cloud-storage).
2. **Create a Bucket**: any unused name, files are **Private**.
3. In the bucket's **Lifecycle Settings**, choose **Keep only the last version of the
   file**. Otherwise deleted files keep using space.
4. **Application Keys > Add a New Application Key**: only this bucket, **Read and Write**.
   The key is shown only once. The *master* application key does not work.

| Setting | Value |
| --- | --- |
| `S3_ENDPOINT` | The bucket's endpoint, such as `s3.eu-central-003.backblazeb2.com` |
| `S3_BUCKET` | The bucket's name |
| `S3_ACCESS_KEY_ID` | `keyID` |
| `S3_SECRET_ACCESS_KEY` | `applicationKey` |

### 4. Job queue: Aiven

1. Sign up at [aiven.io](https://console.aiven.io/signup).
2. Create a **Valkey** service with the **Free** plan, in the offered region nearest to
   Singapore. Valkey is an open-source Redis.
3. When it is running, copy its **Service URI**. It starts with `rediss://`. This is
   `REDIS_URL`.

### 5. Website and API: Vercel

1. Sign up at [vercel.com](https://vercel.com/signup) with GitHub, plan **Hobby**.
2. Choose **Add New > Project** and import the repository. Vercel reads `vercel.json`. Keep
   the root directory as it is. Vercel's GitHub app asks for write access to the code: give it
   only this repository.
3. Under **Environment Variables**, paste this block, complete it, and choose only the
   environment **Production**:

   ```text
   DATABASE_URL=
   REDIS_URL=
   S3_ENDPOINT=
   S3_BUCKET=
   S3_ACCESS_KEY_ID=
   S3_SECRET_ACCESS_KEY=
   CREDENTIALS_ENCRYPTION_KEY=
   JWT_SECRET=
   CLIENT_ORIGIN=https://your-project.vercel.app
   TRUST_PROXY=1
   AI_ON_WORKER=true
   DATABASE_POOL_SIZE=5
   ```

   | Setting | Value |
   | --- | --- |
   | The first six | From steps 2 to 4 |
   | `CREDENTIALS_ENCRYPTION_KEY` | The same as in your `.env` if you want to copy your data in step 7. Otherwise a new one from the command in Part 1, step 3 |
   | `JWT_SECRET` | A new one from the same command, not the one of your `.env` |

4. Choose **Deploy**. This also creates the tables. It takes a few minutes.
5. Vercel shows the address of the website. Put exactly that in `CLIENT_ORIGIN` under
   **Settings > Environment Variables**, and choose **Settings > Functions > Function Region >
   Singapore**, so that the API is next to the database. Then choose **Redeploy** under
   **Deployments**.

### 6. Connect a worker

Create `.env.online` as in [Part 2](#part-2-run-the-worker-for-the-online-version) with the
same values. Then run `npm run online:check` and `npm run online:worker`.

### 7. Copy your data (optional)

This copies all accounts, projects, results and evidence files from your computer. It
needs the PostgreSQL tools (`pg_dump`), refuses to overwrite accounts that are already
online, and changes nothing on your computer. Stop VerityQA on your computer first:

```powershell
npm run online:move -- --yes
```

Do it before anybody signs up online. Without it, create the first administrator like
this: set `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` in `.env`, then run

```powershell
npm run online:admin
```

### 8. Google sign-in and codes by email (optional)

Add the settings under **Settings > Environment Variables** on Vercel, then redeploy.

- **Google:** add `https://<your website>/login` to the authorized redirect URIs of the
  client in the [Google Cloud console](https://console.cloud.google.com/auth/clients), and
  set `GOOGLE_CLIENT_ID` to the client ID. While the app is in "Testing", only the test users
  listed there can sign in; **Audience > Publish app** opens it for everybody.
- **Codes that confirm new email addresses:** set `SMTP_HOST`, `SMTP_USER` and
  `SMTP_PASSWORD`. A Gmail account works with an
  [app password](https://myaccount.google.com/apppasswords).

### 9. The online demo shop (optional)

`demo-shop.test` exists only on your own computer. Online, the shop is a real website with
the same pages and the same two bugs. It is a project of its own, so that it never gets the
settings of VerityQA:

1. On Vercel, choose **Add New > Project** and import the same repository again. Choose
   `server/demo` as **Root Directory** and **Container** as **Framework Preset**, then deploy.
2. In VerityQA, create a connection with the shop's host as allowed host, and an environment
   with its address as base URL. Add the account `shopper@demo-shop.test`, `Demo-shopper-1`.
3. **Verify ownership** shows a text for a file. Add it to the shop's project as the
   environment variable `SHOP_OWNERSHIP_TOKEN`, redeploy the shop, then choose **Check now**.
4. To import its API, replace `http://demo-shop.test` in a copy of
   `server/demo/demo-shop.postman_collection.json` with the new address.

Keep its load tests small: they use up the free limits below, and they measure Vercel's
servers, not your computer.

## Good to know

- **The first visit after a quiet time takes a few seconds,** because the API and the
  database sleep when nobody uses them. The website shows a notice if it takes longer.
- **Imported files can be up to 4.5 MB online,** and 5 MB on your own computer.
- **Limits of the free plans** (December 2026; they can change):

  | Host | Limit |
  | --- | --- |
  | [Vercel](https://vercel.com/docs/plans/hobby) | 4 hours of computing time and 1 million requests a month, for personal, non-commercial use. Beyond that the website pauses; it never costs money without a card |
  | [Aiven](https://aiven.io/docs/products/valkey/concepts/valkey-free-tier) | 1 GB. A service that nobody uses is switched off after an email; switch it on again in the console. Waiting jobs are then queued again |
  | [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) | 1 GB and 100 compute hours a month; sleeps after 5 minutes |
  | [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) | 10 GB. VerityQA deletes evidence after 30 days |

- **Backups:** `npm run online:backup` saves the online database in `backups/online/`. Do it
  regularly, because free plans keep little history.
- **Updates:** Vercel deploys every change of `main`, so merge only after the checks passed.
  This team's own website is not connected to GitHub, and its owner starts each deployment.
  Database changes run first, while the previous version is still online: they must work
  with both. Restart the workers with the same version.
- **Your local version stays separate.** It has its own database and job queue, and can run
  at the same time.

## Problems

| Message | Solution |
| --- | --- |
| `Redis does not answer on localhost:6379` | Start Docker Desktop, then `npm run db:up`. |
| `This port is already in use` or `EADDRINUSE` | VerityQA is already running in another terminal. |
| A run stays on "Waiting" online | No worker runs. Start one (Part 2). |
| "No computer that runs the AI model is connected" | The same. Give the worker half a minute after it started. |
| `online:check`: the database cannot be reached | Copy the address from Neon again, with connection pooling off. |
| `online:check`: the job queue cannot be reached | In the Aiven console, switch the service on, and allow `0.0.0.0/0` under **Allowed IP addresses**. |
| Vercel stops the deployment at "migration:run" | `DATABASE_URL` is missing for **Production**, or not the address from Neon. |
| "This address may not use your session" | `CLIENT_ORIGIN` on Vercel is not exactly the website's address. |
| Google: `redirect_uri_mismatch` | Add the website's address with `/login` (step 8). |
| Stored test accounts cannot be read | `CREDENTIALS_ENCRYPTION_KEY` differs between Vercel and `.env.online`. |
