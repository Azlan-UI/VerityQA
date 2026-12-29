import type { Page, Route } from '@playwright/test'
import type {
  Connection,
  DiscoveredPage,
  DiscoveryRun,
  Environment,
  Project,
  ReportEnvironment,
  ReportHistory,
  ReportOverview,
  ReportSummary,
  TestCaseDetails,
  TestCasePayload,
  TestCounts,
  TestResult,
  TestRun,
  User,
} from '../src/types/api'

export const ACCOUNT = { email: 'dev@example.test', password: 'Only-for-the-fake-api-1' }

const now = () => new Date().toISOString()
/** How often a run is asked for before it is done, so that the page is seen waiting. */
const POLLS = 2

type Body = Record<string, unknown>
class Refusal extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * Plays the server for one browser page. It remembers what it is told, enforces the rules
 * that the client relies on, and uses the client's own types, so a changed contract fails
 * the type check. What it does not know ends up in `unknown`, which fails the test.
 */
export class FakeApi {
  readonly unknown: string[] = []
  signedIn = false
  readonly user: User = { id: 'user-1', name: 'Test Developer', email: ACCOUNT.email, role: 'DEVELOPER', status: 'ACTIVE', createdAt: now(), updatedAt: now() }
  readonly projects: Project[] = []
  readonly connections: Connection[] = []
  readonly discoveries: DiscoveryRun[] = []
  readonly pages: DiscoveredPage[] = []
  readonly testCases: TestCaseDetails[] = []
  readonly runs: { run: TestRun; results: TestResult[]; polls: number }[] = []
  private lastId = 0

  async attach(page: Page) {
    await page.route((url) => url.pathname.startsWith('/api/'), (route) => this.answer(route))
  }

  /** Starts a test inside the app, without the form. */
  async signIn(page: Page) {
    this.signedIn = true
    await page.addInitScript(() => localStorage.setItem('verityqa_signed_in', '1'))
  }

  private id = (kind: string) => `${kind}-${++this.lastId}`

  addProject(name: string, description = ''): Project {
    const project: Project = { id: this.id('project'), name, description, status: 'ACTIVE', archivedByAdmin: false, ownerId: this.user.id, createdAt: now(), updatedAt: now() }
    this.projects.unshift(project)
    return project
  }

  addTestCase(projectId: string, payload: Partial<TestCasePayload> & { title: string }): TestCaseDetails {
    const testCase: TestCaseDetails = {
      id: this.id('test'),
      projectId,
      requirementId: null,
      module: payload.module ?? 'Authentication',
      title: payload.title,
      description: payload.description || null,
      type: payload.type ?? 'FUNCTIONAL',
      priority: payload.priority ?? 'MEDIUM',
      preconditionsJson: payload.preconditions ?? [],
      inputDataJson: payload.inputData ?? [],
      stepsJson: payload.steps ?? [{ action: 'OPEN', path: '/' }],
      assertionsJson: payload.assertions ?? [{ type: 'TEXT_VISIBLE', value: 'Welcome' }],
      expectedResult: payload.expectedResult || null,
      assumptionsJson: [],
      status: 'DRAFT',
      generatedBy: 'DEVELOPER',
      rejectionReason: null,
      reviewedAt: null,
      createdAt: now(),
      evidence: [],
      missing: [],
    }
    this.testCases.unshift(testCase)
    return testCase
  }

  private async answer(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.slice('/api'.length)
    const body = (request.headers()['content-type']?.includes('json') ? request.postDataJSON() : {}) as Body
    try {
      const json = this.handle(request.method(), path, url.searchParams, body)
      if (json === undefined) {
        this.unknown.push(`${request.method()} ${path}`)
        throw new Refusal(501, 'The fake API does not know this address.')
      }
      await route.fulfill({ json })
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      await route.fulfill({ status: error.status, json: { statusCode: error.status, message: error.message } })
    }
  }

  private handle(method: string, path: string, query: URLSearchParams, body: Body): object | undefined {
    const at = `${method} ${path}`
    if (at === 'GET /health/db') return { status: 'ok' }
    if (at === 'GET /auth/options') return { googleClientId: null }
    if (at === 'POST /auth/login') {
      if (body.email !== ACCOUNT.email || body.password !== ACCOUNT.password) throw new Refusal(401, 'Invalid email or password')
      this.signedIn = true
      return { accessToken: 'fake', tokenType: 'Bearer', expiresIn: '1h', user: this.user }
    }
    if (at === 'POST /auth/logout') {
      this.signedIn = false
      return { message: 'Signed out.' }
    }
    if (!this.signedIn) throw new Refusal(401, 'Unauthorized')
    if (at === 'GET /users/me') return this.user
    if (at === 'GET /reports/overview') return this.overview()
    if (at === 'GET /projects') return paginate(this.projects.filter(({ name }) => has(name, query)), query)
    if (at === 'POST /projects') return this.addProject(String(body.name), String(body.description))

    const [, scope, id, ...rest] = path.split('/')
    if (scope === 'projects') return this.inProject(find(this.projects, id), method, rest, query, body)
    if (scope === 'test-cases') return this.testCase(find(this.testCases, id), method, rest)
    if (scope === 'test-runs' && method === 'GET') {
      const entry = this.runs.find(({ run }) => run.id === id)
      if (!entry) throw new Refusal(404, 'Not found')
      if (rest[0] === 'results') return entry.results
      return this.advance(entry)
    }
  }

  private inProject(project: Project, method: string, [part, id, sub]: string[], query: URLSearchParams, body: Body): object | undefined {
    const own = <T extends { projectId: string }>(items: T[]) => items.filter(({ projectId }) => projectId === project.id)
    const at = `${method} ${part ?? ''}`
    if (at === 'GET ') return project
    if (at === 'GET connections') return paginate(own(this.connections), query)
    if (at === 'POST connections' && !id) {
      if (body.authorizationConfirmed !== true) throw new Refusal(400, 'Confirm that you are authorized to test it.')
      const connection: Connection = { id: this.id('connection'), projectId: project.id, name: String(body.name), kind: body.kind as Connection['kind'], allowedHosts: body.allowedHosts as string[], status: 'ACTIVE', authorizationConfirmedAt: now(), environments: [], createdAt: now(), updatedAt: now() }
      this.connections.push(connection)
      return connection
    }
    if (at === 'POST connections' && sub === 'environments') {
      const connection = find(this.connections, id)
      const environment: Environment = { id: this.id('environment'), projectId: project.id, connectionId: connection.id, name: String(body.name), type: body.type as Environment['type'], baseUrl: String(body.baseUrl), configJson: {}, status: 'ENABLED', verificationStatus: 'UNVERIFIED', verifiedAt: null, verificationToken: 'token', hasCredentials: false, createdAt: now(), updatedAt: now() }
      connection.environments.push(environment)
      return environment
    }
    if (at === 'GET api-endpoints' || at === 'GET requirements' || at === 'GET performance-runs') return paginate([], query)
    if (at === 'GET discovery-runs') {
      const runs = own(this.discoveries)
      const active = runs.find(({ status }) => status !== 'COMPLETED')
      if (active?.status === 'QUEUED') active.status = 'RUNNING'
      else if (active) this.finishDiscovery(active)
      return paginate(runs, query)
    }
    if (at === 'POST discovery-runs') {
      const { baseUrl } = this.environment(body)
      const run: DiscoveryRun = { id: this.id('discovery'), projectId: project.id, connectionId: String(body.connectionId), baseUrl, status: 'QUEUED', limitsJson: { maxPages: Number(body.maxPages), maxDepth: Number(body.maxDepth) }, summaryJson: null, errorSummary: null, startedAt: null, completedAt: null, createdAt: now() }
      this.discoveries.unshift(run)
      return run
    }
    if (at === 'GET discovered-pages') return paginate(own(this.pages).filter(({ title }) => has(title ?? '', query)), query)
    if (at === 'GET test-cases') {
      const status = query.get('status')
      const type = query.get('type')
      return paginate(
        own(this.testCases).filter((item) => has(item.title, query) && (status ? item.status === status : item.status !== 'ARCHIVED') && (!type || item.type === type)),
        query,
      )
    }
    if (at === 'POST test-cases') return this.addTestCase(project.id, body as unknown as TestCasePayload)
    if (at === 'GET test-runs') return paginate(own(this.runs.map(({ run }) => run)), query)
    if (at === 'POST test-runs') return this.startRun(project, body)
    if (at === 'GET reports') return id === 'summary' ? this.summary(project) : id === 'history' ? this.history(project) : undefined
  }

  private testCase(testCase: TestCaseDetails, method: string, [action]: string[]): object | undefined {
    if (method === 'GET' && !action) return testCase
    if (method === 'POST' && action === 'approve') return Object.assign(testCase, { status: 'APPROVED', reviewedAt: now() })
  }

  private environment(body: Body): Environment {
    return find(this.connections.flatMap(({ environments }) => environments), String(body.environmentId))
  }

  private finishDiscovery(run: DiscoveryRun) {
    Object.assign(run, { status: 'COMPLETED', startedAt: run.createdAt, completedAt: now(), summaryJson: { endpointsAdded: 0, endpointsSeen: 0, stoppedBy: null, blockedHosts: [], skippedLinks: [] } } satisfies Partial<DiscoveryRun>)
    for (const [path, title] of [['/', 'Home'], ['/login', 'Sign in'], ['/cart', 'Your cart']]) {
      this.pages.push({ id: this.id('page'), projectId: run.projectId, url: run.baseUrl + path, path, title, status: 'ACCESSIBLE', httpStatus: 200, detail: null, depth: path === '/' ? 0 : 1, pageType: null, moduleCandidate: null })
    }
  }

  private startRun(project: Project, body: Body): object {
    const environment = this.environment(body)
    const wanted = body.testCaseIds as string[] | undefined
    // Whatever the client asks for, a test that nobody approved never runs.
    const tests = this.testCases.filter(({ id, projectId, status }) => projectId === project.id && status === 'APPROVED' && (!wanted || wanted.includes(id)))
    if (tests.length === 0) throw new Refusal(400, 'There are no approved tests to run.')
    const run: TestRun = { id: this.id('run'), projectId: project.id, connectionId: environment.connectionId, environmentId: environment.id, baseUrl: environment.baseUrl, status: 'RUNNING', scopeJson: { modules: [], types: [], picked: !!wanted }, configJson: { environmentName: environment.name, environmentType: environment.type }, totalTests: tests.length, summaryJson: null, errorSummary: null, startedAt: now(), completedAt: null, createdAt: now() }
    const results = tests.map((test): TestResult => ({ id: this.id('result'), testCaseId: test.id, snapshotJson: { title: test.title, module: test.module, type: test.type, steps: test.stepsJson, assertions: test.assertionsJson }, status: null, attempts: 1, durationMs: null, errorSummary: null, metricsJson: null, aiAnalysisJson: null, evidence: [] }))
    this.runs.unshift({ run, results, polls: 0 })
    return { ...run, leftOut: [] }
  }

  /** A test fails if it looks for the word "missing". */
  private advance(entry: (typeof this.runs)[number]): TestRun {
    const { run, results } = entry
    if (run.status !== 'RUNNING' || ++entry.polls <= POLLS) return run
    for (const result of results) {
      const { steps, assertions } = result.snapshotJson
      const checks = assertions.map(({ value }) => {
        const ok = !value?.includes('missing')
        return { ok, detail: ok ? null : `The page does not show "${value}".` }
      })
      const problem = checks.find(({ ok }) => !ok)
      Object.assign(result, { status: problem ? 'FAILED' : 'PASSED', durationMs: 640, errorSummary: problem?.detail ?? null, metricsJson: { steps: steps.map(() => ({ ok: true, durationMs: 120, detail: null })), checks } } satisfies Partial<TestResult>)
    }
    const failed = results.filter(({ status }) => status === 'FAILED').length
    const passed = results.length - failed
    return Object.assign(run, { status: failed === 0 ? 'PASSED' : passed === 0 ? 'FAILED' : 'PARTIAL', completedAt: now(), summaryJson: { passed, failed, blocked: 0, skipped: 0, inconclusive: 0 } } satisfies Partial<TestRun>)
  }

  private newestResult = (testCaseId: string) =>
    this.runs.flatMap(({ run, results }) => results.map((result) => ({ run, result }))).find(({ result }) => result.testCaseId === testCaseId && result.status)

  private count(tests: TestCaseDetails[]): TestCounts {
    const states = tests.map(({ id }) => this.newestResult(id)?.result.status)
    const passed = states.filter((state) => state === 'PASSED').length
    const failed = states.filter((state) => state === 'FAILED').length
    return { approved: tests.length, passed, failed, blocked: 0, inconclusive: 0, notRun: tests.length - passed - failed }
  }

  private approved = (projectId: string) => this.testCases.filter((test) => test.projectId === projectId && test.status === 'APPROVED')
  private ended = (projectId: string) => this.runs.map(({ run }) => run).filter((run) => run.projectId === projectId && run.completedAt)

  private overview(): ReportOverview {
    return {
      projects: this.projects.map(({ id, name }) => ({ id, name, lastRunAt: this.ended(id).at(0)?.createdAt ?? null, tests: this.count(this.approved(id)) })),
      recentRuns: this.runs.map(({ run }) => ({ kind: 'TEST', id: run.id, projectId: run.projectId, projectName: find(this.projects, run.projectId).name, environmentName: run.configJson.environmentName, status: run.status, createdAt: run.createdAt })),
    }
  }

  private summary(project: Project): ReportSummary {
    const environments = this.connections
      .filter(({ projectId }) => projectId === project.id)
      .flatMap((connection) => connection.environments.map(({ id, name, type, baseUrl }): ReportEnvironment => ({ id, name, type, baseUrl, connectionName: connection.name })))
    const tests = this.approved(project.id)
    const modules = [...new Set(tests.map(({ module }) => module))]
    return {
      generatedAt: now(),
      projectName: project.name,
      environments,
      environment: (this.ended(project.id).length > 0 && environments[0]) || null,
      tests: this.count(tests),
      modules: modules.map((module) => ({ module, ...this.count(tests.filter((test) => test.module === module)) })),
      problems: tests.flatMap(({ id, title, module, type }) => {
        const newest = this.newestResult(id)
        return newest?.result.status === 'FAILED'
          ? [{ testCaseId: id, title, module, type, status: 'FAILED' as const, errorSummary: newest.result.errorSummary, testRunId: newest.run.id, testedAt: newest.run.createdAt }]
          : []
      }),
      endpoints: [],
      totalEndpoints: 0,
      performance: null,
    }
  }

  private history(project: Project): ReportHistory {
    const testRuns = this.ended(project.id).map((run) => ({ ...run, environmentName: run.configJson.environmentName }))
    return { testRuns, performanceRuns: [], frequentFailures: [] }
  }
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find((candidate) => candidate.id === id)
  if (!item) throw new Refusal(404, 'Not found')
  return item
}

const has = (text: string, query: URLSearchParams) => text.toLowerCase().includes((query.get('search') ?? '').toLowerCase())

function paginate<T>(items: T[], query: URLSearchParams) {
  const page = Number(query.get('page') ?? 1)
  const limit = Number(query.get('limit') ?? 10)
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit }
}
