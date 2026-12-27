import { apiImportsApi, connectionsApi, discoveryApi, projectsApi, testCasesApi, testRunsApi } from '../../lib/apiClient'
import type { TestRun } from '../../types/api'
import { countTests, isActive, RUN_STATUS } from '../test-runs/labels'

interface Facts {
  environments: number
  /** Only websites can be explored. The calls of an API are imported. */
  hasWebsite: boolean
  endpoints: number
  explored: boolean
  drafts: number
  approved: number
  runs: number
  lastRun: TestRun | null
}

export const STEP_NAMES = [
  { icon: 'connections', title: 'Connect' },
  { icon: 'discovery', title: 'Discover' },
  { icon: 'test-cases', title: 'Plan' },
  { icon: 'requirements', title: 'Approve' },
  { icon: 'report', title: 'Prove' },
]

/** Shown until the state of each step is known. */
export const UNKNOWN_STEPS = STEP_NAMES.map((name) => ({ ...name, state: '\u00a0', done: false, path: null }))

interface Step {
  icon: string
  title: string
  /** What there is so far. */
  state: string
  done: boolean
  path: string
}

export interface Progress {
  steps: Step[]
  /** The step to do next. After the last one it is the number of steps. */
  current: number
  advice: { text: string; label: string; path: string }
}

export interface ProjectProgress extends Progress {
  archived: boolean
  /** Something runs in the background, so the progress changes by itself. */
  busy: boolean
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export async function loadProgress(projectId: string): Promise<ProjectProgress> {
  const one = { page: 1, limit: 1 }
  const [project, connections, endpoints, discoveries, drafts, approved, runs] = await Promise.all([
    projectsApi.get(projectId),
    connectionsApi.list(projectId, { page: 1, limit: 50 }),
    apiImportsApi.list(projectId, { search: '', method: '', connectionId: '', ...one }),
    discoveryApi.listRuns(projectId),
    testCasesApi.list(projectId, { status: 'DRAFT', ...one }),
    testCasesApi.list(projectId, { status: 'APPROVED', ...one }),
    testRunsApi.list(projectId, { status: '', ...one }),
  ])
  const active = connections.items.filter(({ status }) => status === 'ACTIVE')
  const lastRun = runs.items.at(0) ?? null
  const progress = describeProgress({
    environments: active.reduce((sum, { environments }) => sum + environments.length, 0),
    hasWebsite: active.length === 0 || active.some(({ kind }) => kind !== 'API'),
    endpoints: endpoints.total,
    explored: discoveries.items.some(({ status }) => status === 'COMPLETED'),
    drafts: drafts.total,
    approved: approved.total,
    runs: runs.total,
    lastRun,
  })
  return {
    ...progress,
    archived: project.status === 'ARCHIVED',
    busy: (lastRun !== null && isActive(lastRun)) || discoveries.items.some(({ status }) => status === 'QUEUED' || status === 'RUNNING'),
  }
}

export function describeProgress(facts: Facts): Progress {
  const { environments, hasWebsite, endpoints, explored, drafts, approved, runs, lastRun } = facts
  const running = lastRun !== null && isActive(lastRun)
  const evidence = hasWebsite ? 'discovery' : 'api-endpoints'
  const steps: Step[] = [
    {
      ...STEP_NAMES[0], path: 'connections', done: environments > 0,
      state: environments > 0 ? count(environments, 'environment') : 'Nothing connected',
    },
    {
      ...STEP_NAMES[1], path: evidence, done: explored || endpoints > 0,
      state: endpoints > 0 ? count(endpoints, 'API call') : explored ? 'Site explored' : 'Not explored',
    },
    {
      ...STEP_NAMES[2], path: 'requirements', done: drafts + approved > 0,
      state: drafts + approved > 0 ? `${countTests(drafts + approved)} written` : 'No tests yet',
    },
    {
      ...STEP_NAMES[3], path: 'test-cases', done: approved > 0,
      state: drafts > 0 ? `${drafts} to review` : approved > 0 ? `${countTests(approved)} approved` : 'Nothing approved',
    },
    {
      ...STEP_NAMES[4], path: 'test-runs', done: runs > (running ? 1 : 0),
      state: lastRun ? `Last run: ${RUN_STATUS[lastRun.status].label.toLowerCase()}` : 'Not run yet',
    },
  ]

  // Steps can be skipped, such as discovery by whoever writes the tests by hand. A connection cannot.
  const current = steps[0].done ? steps.findLastIndex(({ done }) => done) + 1 : 0
  if (running) return { steps, current, advice: { text: 'Your tests are running right now.', label: 'Watch the run', path: `test-runs/${lastRun.id}` } }

  const advice = [
    { text: 'Tell VerityQA which website or API to test.', label: 'Add a connection', path: 'connections' },
    hasWebsite
      ? { text: 'Let VerityQA look around your site. It only reads and changes nothing.', label: 'Explore the site', path: evidence }
      : { text: 'Import your Postman or OpenAPI file, so VerityQA knows the API.', label: 'Import the API', path: evidence },
    { text: 'Say what matters in plain words, and get tests drafted for it.', label: 'Describe what to test', path: 'requirements' },
    { text: `${countTests(drafts)} ${drafts === 1 ? 'waits' : 'wait'} for your approval. Nothing runs until you say so.`, label: 'Review the tests', path: 'test-cases' },
    { text: `${countTests(approved)} ${approved === 1 ? 'is' : 'are'} approved and ready to run.`, label: 'Run the tests', path: 'test-runs' },
  ].at(current)
  if (advice) return { steps, current, advice }

  if (lastRun && ['FAILED', 'PARTIAL', 'ERROR'].includes(lastRun.status)) {
    return { steps, current, advice: { text: 'The last run found something. Look at the evidence.', label: 'See what went wrong', path: `test-runs/${lastRun.id}` } }
  }
  if (drafts > 0) {
    return { steps, current, advice: { text: `${countTests(drafts)} still ${drafts === 1 ? 'waits' : 'wait'} for your approval.`, label: 'Review the tests', path: 'test-cases' } }
  }
  return { steps, current, advice: { text: 'The evidence is in. See the state of the whole project.', label: 'Open the report', path: 'report' } }
}
