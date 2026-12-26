// pg_dump, pg_restore and psql, for the scripts next to this file.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** The folder of pg_dump: PG_BIN, the newest Windows installation or the PATH. */
function findTools() {
  if (process.env.PG_BIN) return process.env.PG_BIN
  const installed = 'C:/Program Files/PostgreSQL'
  if (process.platform !== 'win32' || !existsSync(installed)) return ''
  const [newest] = readdirSync(installed).sort((a, b) => Number(b) - Number(a))
  return join(installed, newest, 'bin')
}

/** The same names as in server/src/config/database.config.ts. */
export function readTarget(env) {
  if (env.DATABASE_URL) {
    if (!URL.canParse(env.DATABASE_URL)) throw new Error('DATABASE_URL is not a valid address')
    const url = new URL(env.DATABASE_URL)
    return {
      database: decodeURIComponent(url.pathname.slice(1)),
      pgEnv: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGSSLMODE: url.searchParams.get('sslmode') ?? 'require',
      },
    }
  }
  const setting = (name, short, container) => env[`DATABASE_${name}`] || env[`DB_${short}`] || env[`POSTGRES_${container}`]
  return {
    database: setting('NAME', 'NAME', 'DB') || 'verityqa',
    pgEnv: {
      ...process.env,
      PGHOST: setting('HOST', 'HOST', 'HOST') || 'localhost',
      PGPORT: setting('PORT', 'PORT', 'PORT') || '5432',
      PGUSER: setting('USERNAME', 'USERNAME', 'USER') || 'verityqa',
      PGPASSWORD: setting('PASSWORD', 'PASSWORD', 'PASSWORD') || '',
    },
  }
}

export function runTool(target, tool, args) {
  const path = join(findTools(), tool)
  const { status, stdout, error } = spawnSync(path, ['--no-password', ...args], {
    env: target.pgEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (error) throw new Error(`${tool} was not found. Install the PostgreSQL tools or set PG_BIN to their folder.`)
  if (status !== 0) throw new Error(`${tool} failed`)
  return stdout.trim()
}
