// The online VerityQA (docs/DEPLOYMENT.md), with the settings in .env.online:
//   npm run online:check     tests every setting and program of this computer
//   npm run online:worker    does the same, then runs the worker until Ctrl+C
//   npm run online:backup    saves the online database in backups/online/
//   npm run online:admin     creates the administrator of ADMIN_SEED_EMAIL in .env
//   npm run online:move      copies this computer's database and evidence files
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { readTarget, runTool } from './postgres-tools.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = join(root, 'server')
const need = createRequire(join(server, 'package.json'))
const NEEDED = ['DATABASE_URL', 'REDIS_URL', 'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'CREDENTIALS_ENCRYPTION_KEY']

const readEnv = (path) => (existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {})
/** What the server reads on this computer: server/.env comes first. */
const local = { ...readEnv(join(root, '.env')), ...readEnv(join(server, '.env')) }
if (local.PG_BIN) process.env.PG_BIN ??= local.PG_BIN

function readSettings() {
  const file = join(root, '.env.online')
  if (!existsSync(file)) throw new Error('.env.online is missing. Copy .env.online.example to .env.online and fill it in (docs/DEPLOYMENT.md).')
  const online = readEnv(file)
  const missing = NEEDED.filter((name) => !online[name])
  if (missing.length > 0) throw new Error(`Fill in .env.online: ${missing.join(', ')}`)
  if (Buffer.from(online.CREDENTIALS_ENCRYPTION_KEY, 'base64').length !== 32) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY in .env.online is not 32 bytes in base64')
  }
  // "production" is also the name of the online queue.
  return { ...local, ...online, NODE_ENV: 'production', AI_ON_WORKER: 'true' }
}

function build() {
  if (!existsSync(join(server, 'node_modules'))) throw new Error('Run "npm run install:all" first')
  console.log('Building...')
  const { status } = spawnSync('npm run build', { cwd: server, shell: true, stdio: ['ignore', 'ignore', 'inherit'] })
  if (status !== 0) throw new Error('The build failed')
}

const asConfig = (env) => ({ get: (name) => env[name] })

function openStorage(env) {
  const { BucketStore } = need('./dist/artifacts/bucket-store.js')
  return new BucketStore(asConfig(env))
}

async function query(env, sql) {
  const { Client } = need('pg')
  const { resolveDatabaseConfig } = need('./dist/config/database.config.js')
  const { host, port, username: user, password, database, ssl } = resolveDatabaseConfig(env)
  const client = new Client({ host, port, user, password, database, ssl, connectionTimeoutMillis: 15_000 })
  await client.connect()
  try {
    return (await client.query(sql)).rows
  } finally {
    await client.end()
  }
}

const countUsers = async (env) => {
  const [{ found }] = await query(env, `SELECT to_regclass('public.users') IS NOT NULL AS found`)
  if (!found) return null
  return (await query(env, 'SELECT count(*)::int AS total FROM users'))[0].total
}

const services = {
  'Database (Neon)': async (env) => {
    const users = await countUsers(env)
    if (users === null) throw new Error('It has no tables yet. Deploy the API first.')
    return `${users} accounts`
  },
  'Job queue (Render)': async (env) => {
    const Redis = need('ioredis').default
    const { redisConnection } = need('./dist/jobs/jobs.module.js')
    const redis = new Redis({ ...redisConnection(asConfig(env)), lazyConnect: true, connectTimeout: 15_000, retryStrategy: null, maxRetriesPerRequest: 0 })
    let problem
    redis.on('error', (error) => (problem = error))
    try {
      await redis.connect()
      await redis.ping()
    } catch (error) {
      throw problem ?? error
    } finally {
      redis.disconnect()
    }
  },
  'Evidence files (Backblaze)': async (env) => {
    const store = openStorage(env)
    const { storagePath } = await store.save('online-check', 'txt', Buffer.from('ok'))
    try {
      if (!(await store.read(storagePath))) throw new Error('A file that was just stored is not there')
    } finally {
      await store.remove(storagePath)
    }
  },
}

const programs = {
  'Browser (Chromium)': async () => {
    const browser = await need('playwright').chromium.launch().catch(() => {
      throw new Error('Run "npm --prefix server run browser:install"')
    })
    await browser.close()
  },
  'Load tests (k6)': async (env) => {
    const { status, stdout } = spawnSync(env.K6_PATH || 'k6', ['version'], { encoding: 'utf8' })
    if (status !== 0) throw new Error('Not found. On Windows: winget install GrafanaLabs.k6, or set K6_PATH')
    return stdout.split(' ').slice(0, 2).join(' ').trim()
  },
  'AI model (Ollama)': async (env) => {
    const { OllamaClient } = need('./dist/ollama/ollama.client.js')
    const { problem, model } = await new OllamaClient(asConfig(env)).check()
    if (problem) throw new Error(`${problem} See https://ollama.com/download`)
    return model
  },
}

async function test(checks, env) {
  const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    try {
      return { name, isReady: true, text: (await check(env)) ?? '' }
    } catch (error) {
      return { name, isReady: false, text: error.message || error.code || String(error) }
    }
  }))
  for (const { name, isReady, text } of results) {
    console.log(`${isReady ? 'ok     ' : 'PROBLEM'}  ${name}${text && `: ${text}`}`)
  }
  return results.every(({ isReady }) => isReady)
}

async function check() {
  const env = readSettings()
  build()
  const [online, installed] = [await test(services, env), await test(programs, env)]
  if (!online || !installed) process.exitCode = 1
  return { env, online, installed }
}

async function worker(options) {
  const { env, online, installed } = await check()
  if (!online) throw new Error('The worker was not started, because it cannot reach the online VerityQA.')
  // It takes every kind of job, so a missing program would make them fail.
  if (!installed && !options.includes('--anyway')) {
    throw new Error('The worker was not started. Fix the problems above, or add "-- --anyway": then the jobs that need them fail.')
  }
  process.exitCode = 0
  console.log('\nThe worker is starting. Keep this window open, and press Ctrl+C to stop.\n')
  const child = spawn(process.execPath, ['dist/jobs/worker'], {
    cwd: server, stdio: 'inherit', env: { ...process.env, LOG_FORMAT: 'text', ...env },
  })
  // Ctrl+C reaches the worker as well. Wait until it has put its job back.
  process.on('SIGINT', () => {})
  process.on('SIGTERM', () => child.kill('SIGTERM'))
  child.on('exit', (code) => (process.exitCode = code ?? 0))
}

function backup() {
  const { DATABASE_URL } = readSettings()
  const { status } = spawnSync(process.execPath, [join(root, 'scripts/backup.mjs'), 'backup'], {
    stdio: 'inherit', env: { ...process.env, DATABASE_URL, BACKUP_FOLDER: 'online' },
  })
  process.exitCode = status ?? 1
}

function admin() {
  const env = readSettings()
  if (!env.ADMIN_SEED_EMAIL || !env.ADMIN_SEED_PASSWORD) throw new Error('Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in .env first')
  build()
  const { status } = spawnSync(process.execPath, ['dist/database/seeds/seed-admin'], { cwd: server, stdio: 'inherit', env: { ...process.env, ...env } })
  process.exitCode = status ?? 1
}

async function moveDatabase(env) {
  const users = await countUsers(env)
  if (users) throw new Error(`The online database already has ${users} accounts, so nothing was changed. To copy only the evidence files, add "-- --files".`)
  const from = readTarget(local)
  const folder = join(root, 'backups')
  const file = join(folder, `move-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.dump`)
  mkdirSync(folder, { recursive: true })
  console.log('Copying the database...')
  try {
    runTool(from, 'pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', file, from.database])
    const to = readTarget(env)
    // One transaction: after a problem, the online database is as before.
    runTool(to, 'pg_restore', ['--no-owner', '--no-privileges', '--clean', '--if-exists', '--single-transaction', '--exit-on-error', '--dbname', to.database, file])
  } finally {
    rmSync(file, { force: true })
  }
  const tables = (await query(local, `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map(({ name }) => name)
  const counts = tables.map((name) => `SELECT '${name}' AS name, count(*)::int AS total FROM "${name}"`).join(' UNION ALL ')
  const [before, after] = await Promise.all([query(local, counts), query(env, counts)])
  const online = new Map(after.map(({ name, total }) => [name, total]))
  const different = before.filter(({ name, total }) => online.get(name) !== total)
  if (different.length > 0) throw new Error(`These tables differ: ${different.map(({ name }) => name).join(', ')}. Was VerityQA still running here?`)
  console.log(`Copied ${tables.length} tables. Every table has the same number of rows.`)
}

async function moveFiles(env) {
  const store = openStorage(env)
  const folder = resolve(server, local.ARTIFACTS_DIR || 'artifacts')
  const waiting = await query(local, 'SELECT storage_path AS path FROM evidence_artifacts')
  console.log(`Copying ${waiting.length} evidence files...`)
  let copied = 0
  let missing = 0
  const copy = async () => {
    for (let item = waiting.pop(); item; item = waiting.pop()) {
      const file = join(folder, item.path)
      if (!existsSync(file)) {
        missing += 1
        continue
      }
      await store.write(item.path, readFileSync(file))
      copied += 1
    }
  }
  await Promise.all(Array.from({ length: 6 }, copy))
  console.log(`Copied ${copied} files.${missing ? ` ${missing} are no longer on this computer.` : ''}`)
}

async function move(options) {
  const env = readSettings()
  if (!options.includes('--yes') && !options.includes('--files')) {
    throw new Error('This copies all accounts, projects and evidence files of this computer to the online VerityQA. Nothing here is changed. Stop VerityQA here, then add "-- --yes".')
  }
  if (env.CREDENTIALS_ENCRYPTION_KEY !== local.CREDENTIALS_ENCRYPTION_KEY) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY must be the same in .env and .env.online, or the copied test accounts cannot be read.')
  }
  build()
  if (!options.includes('--files')) await moveDatabase(env)
  await moveFiles(env)
}

try {
  const [command, ...options] = process.argv.slice(2)
  const commands = { check, worker, backup, admin, move }
  if (!commands[command]) throw new Error('Use check, worker, backup, admin or move')
  await commands[command](options)
} catch (error) {
  console.error(`\n${error.message}`)
  process.exitCode = 1
}
