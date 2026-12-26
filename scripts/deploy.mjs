// Builds and starts docker-compose.prod.yml, and goes back to the last healthy
// version by itself if the new one does not become healthy.
//   npm run deploy                     builds this folder
//   npm run deploy -- --tag <tag>      starts images that were built before
//   npm run deploy:rollback            starts the version before the current one
//   npm run deploy:down                stops everything and keeps the data
//
// The database is not taken back: a migration must also work with the version
// before it. A backup is made before each deployment.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const stateFile = join(root, '.deploy', 'state.json')
const WAIT_SECONDS = Number(process.env.DEPLOY_WAIT_SECONDS) || 120

/** { current, previous }: tags of versions that became healthy. */
const readState = () => existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {}

function call(program, args, tag, options = {}) {
  return spawnSync(program, args, {
    cwd: root, encoding: 'utf8', stdio: 'inherit', env: { ...process.env, ...(tag && { TAG: tag }) }, ...options,
  })
}

const compose = (tag, ...args) => call('docker', ['compose', '-f', 'docker-compose.prod.yml', ...args], tag).status === 0

/** Waits until every service, or the named ones, are healthy. */
const start = (tag, ...services) =>
  compose(tag, 'up', '--detach', '--no-build', '--wait', '--wait-timeout', String(WAIT_SECONDS), ...services)

const migrate = (tag) => start(tag, 'postgres') && compose(tag, 'run', '--rm', 'migrate')

function newTag() {
  const git = (...args) => call('git', args, null, { stdio: 'pipe' }).stdout?.trim()
  const commit = git('rev-parse', '--short=12', 'HEAD') || 'local'
  return git('status', '--porcelain') ? `${commit}-${Date.now()}` : commit
}

function backUp() {
  const state = readState()
  if (!state.current) return true
  console.log('Saving the database')
  mkdirSync(join(root, 'backups'), { recursive: true })
  return compose(state.current, 'exec', '--no-TTY', 'backup', 'sh', '-c',
    'f=/backups/verityqa-$(date -u +%Y-%m-%dT%H-%M-%S)-deploy.dump; pg_dump --format=custom --file=$f.part && mv $f.part $f')
}

function deploy(tag) {
  const { current, previous } = readState()
  console.log(`Starting version ${tag}`)
  if (migrate(tag) && start(tag)) {
    mkdirSync(dirname(stateFile), { recursive: true })
    writeFileSync(stateFile, JSON.stringify({ current: tag, previous: tag === current ? previous : current }))
    console.log(`Version ${tag} is running.`)
    return true
  }
  console.error(`Version ${tag} did not become healthy.`)
  compose(tag, 'logs', '--tail', '20', 'api', 'gateway')
  if (!current) {
    console.error('There is no earlier version to go back to.')
    return false
  }
  console.error(`Going back to version ${current}`)
  console.error(start(current) ? `Version ${current} is running again.` : `Version ${current} did not start either. Look at it now.`)
  return false
}

const [command, value] = process.argv.slice(2)
let ok
if (command === 'down') {
  ok = compose(readState().current, 'down')
} else if (command === 'rollback') {
  const { previous } = readState()
  if (!previous) console.error('There is no earlier version to go back to.')
  ok = Boolean(previous) && deploy(previous)
} else {
  const tag = command === '--tag' ? value : newTag()
  ok = Boolean(tag) && (command === '--tag' || compose(tag, 'build')) && backUp() && deploy(tag)
}
process.exitCode = ok ? 0 : 1
