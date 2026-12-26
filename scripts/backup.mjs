// Backups of the development database:
//   npm run db:backup                     saves a copy in backups/
//   npm run db:backup:check [-- file]     proves that a copy can be restored
//   npm run db:restore -- file --yes      replaces the database with a copy
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'))
const { env } = process
const folder = join(root, 'backups')
const keep = Number(env.BACKUP_KEEP) || 14
// The same names as in server/src/config/database.config.ts.
const setting = (name, short, container) => env[`DATABASE_${name}`] || env[`DB_${short}`] || env[`POSTGRES_${container}`]
const database = setting('NAME', 'NAME', 'DB') || 'verityqa'
const pgEnv = {
  ...env,
  PGHOST: setting('HOST', 'HOST', 'HOST') || 'localhost',
  PGPORT: setting('PORT', 'PORT', 'PORT') || '5432',
  PGUSER: setting('USERNAME', 'USERNAME', 'USER') || 'verityqa',
  PGPASSWORD: setting('PASSWORD', 'PASSWORD', 'PASSWORD') || '',
}

/** The folder of pg_dump: PG_BIN, the newest Windows installation or the PATH. */
function findTools() {
  if (env.PG_BIN) return env.PG_BIN
  const installed = 'C:/Program Files/PostgreSQL'
  if (process.platform !== 'win32' || !existsSync(installed)) return ''
  const [newest] = readdirSync(installed).sort((a, b) => Number(b) - Number(a))
  return join(installed, newest, 'bin')
}

function run(tool, args) {
  const path = join(findTools(), tool)
  const { status, stdout, error } = spawnSync(path, ['--no-password', ...args], {
    env: pgEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (error) throw new Error(`${tool} was not found. Install the PostgreSQL tools or set PG_BIN to their folder.`)
  if (status !== 0) throw new Error(`${tool} failed`)
  return stdout.trim()
}

function docker(...args) {
  const { status, stdout, error } = spawnSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  if (error || status !== 0) throw new Error(`docker ${args[0]} failed. Docker Desktop must be running.`)
  return stdout.trim()
}

const sql = (name, text) => run('psql', ['--dbname', name, '--no-psqlrc', '--quiet', '--tuples-only', '--no-align', '--set', 'ON_ERROR_STOP=1', '--command', text])
const list = () => existsSync(folder) ? readdirSync(folder).filter((name) => /^verityqa-.*\.dump$/.test(name)).sort() : []

function backup() {
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `verityqa-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.dump`)
  // Only a complete file gets its final name.
  run('pg_dump', ['--format=custom', '--no-owner', '--file', `${file}.part`, database])
  renameSync(`${file}.part`, file)
  for (const old of list().slice(0, -keep)) rmSync(join(folder, old))
  console.log(`Saved ${file}`)
}

function chooseFile(name) {
  const newest = list().at(-1)
  if (!name && !newest) throw new Error('There is no backup yet. Run "npm run db:backup" first.')
  const file = name ? resolve(env.INIT_CWD || root, name) : join(folder, newest)
  if (!existsSync(file)) throw new Error(`${file} does not exist`)
  return file
}

function check(wanted) {
  const file = chooseFile(wanted)
  // A throwaway server, so the check needs no rights on the real one.
  const major = Math.floor(Number(sql(database, 'SHOW server_version_num')) / 10_000)
  const name = `verityqa-backup-check-${process.pid}`
  docker('run', '--rm', '--detach', '--name', name, '--network', 'none',
    '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', '--volume', `${dirname(file)}:/backups:ro`, `postgres:${major}-alpine`)
  try {
    const inside = (...args) => docker('exec', '--user', 'postgres', name, ...args)
    // The first start of the image listens only on a socket, then restarts.
    inside('sh', '-c', 'for i in $(seq 60); do pg_isready -q -h 127.0.0.1 && exit 0; sleep 1; done; exit 1')
    inside('pg_restore', '--no-owner', '--no-privileges', '--exit-on-error', '--dbname', 'postgres', `/backups/${basename(file)}`)
    const count = (table) => inside('psql', '--tuples-only', '--no-align', '--command', `SELECT count(*) FROM ${table}`)
    console.log(`${file} can be restored: ${count('users')} users, ${count('projects')} projects, ${count('test_runs')} test runs.`)
  } finally {
    docker('stop', name)
  }
}

function restore(name) {
  if (!name) throw new Error('Name the file to restore')
  const file = chooseFile(name)
  if (!process.argv.includes('--yes')) {
    throw new Error(`This replaces everything in the database "${database}". Stop VerityQA, then add --yes.`)
  }
  backup()
  run('pg_restore', ['--no-owner', '--clean', '--if-exists', '--single-transaction', '--exit-on-error', '--dbname', database, file])
  console.log(`Restored ${file}. The state before it was saved as well.`)
}

try {
  const [command, file] = process.argv.slice(2).filter((arg) => arg !== '--yes')
  const commands = { backup, check, restore }
  if (!commands[command]) throw new Error('Use backup, check or restore')
  commands[command](file)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
