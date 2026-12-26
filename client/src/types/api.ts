export type UserRole = 'ADMIN' | 'DEVELOPER'
export type UserStatus = 'ACTIVE' | 'DISABLED'
export type ProjectStatus = 'ACTIVE' | 'ARCHIVED'

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  status: UserStatus
  createdAt: string
  updatedAt: string
}

/** The address must be confirmed before there is an account. */
export interface PendingRegistration {
  registrationId: string
  message: string
}

export interface AuthResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: string
  user: User
}

export interface Project {
  id: string
  name: string
  description: string | null
  status: ProjectStatus
  /** Then only an administrator can restore it. */
  archivedByAdmin: boolean
  ownerId: string
  createdAt: string
  updatedAt: string
}

export interface PaginatedProjects {
  items: Project[]
  total: number
  page: number
  limit: number
}

export type ConnectionKind = 'WEBSITE' | 'API' | 'BOTH'
export type ConnectionStatus = 'ACTIVE' | 'ARCHIVED'
export type EnvironmentType = 'DEVELOPMENT' | 'STAGING' | 'TESTING' | 'PRODUCTION'
export type EnvironmentStatus = 'ENABLED' | 'DISABLED'
export type VerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'FAILED'

export interface Environment {
  id: string
  projectId: string
  connectionId: string
  name: string
  type: EnvironmentType
  baseUrl: string
  configJson: Record<string, unknown>
  status: EnvironmentStatus
  verificationStatus: VerificationStatus
  verifiedAt: string | null
  /** Public: whoever serves it on the site proves control of it. */
  verificationToken: string
  hasCredentials: boolean
  createdAt: string
  updatedAt: string
}

export interface Connection {
  id: string
  projectId: string
  name: string
  kind: ConnectionKind
  allowedHosts: string[]
  status: ConnectionStatus
  authorizationConfirmedAt: string
  environments: Environment[]
  createdAt: string
  updatedAt: string
}

export interface PaginatedConnections {
  items: Connection[]
  total: number
  page: number
  limit: number
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type ApiEndpointSource = 'POSTMAN' | 'OPENAPI' | 'OBSERVED'

export interface ApiEndpoint {
  id: string
  projectId: string
  connectionId: string
  method: HttpMethod
  path: string
  summary: string | null
  authType: string | null
  hasScripts: boolean
  source: ApiEndpointSource
  createdAt: string
  updatedAt: string
}

export interface ApiEndpointDetails extends ApiEndpoint {
  parametersJson: {
    in: 'path' | 'query' | 'header' | 'cookie'
    name: string
    required: boolean
    description?: string
  }[]
  requestSchemaJson: {
    contentType: string | null
    required?: boolean
    schema?: unknown
    example?: unknown
  } | null
  responseExamplesJson: {
    status: string
    description?: string
    schema?: unknown
    example?: unknown
  }[]
}

export interface PaginatedApiEndpoints {
  items: ApiEndpoint[]
  total: number
  page: number
  limit: number
}

export interface ApiImportResult {
  connectionId: string
  source: ApiEndpointSource
  title: string
  created: number
  updated: number
  skippedCount: number
  skipped: { name: string; reason: string }[]
}

export type DiscoveryRunStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'
export type DiscoveredPageStatus = 'ACCESSIBLE' | 'PROTECTED' | 'REDIRECTED' | 'INACCESSIBLE'

export interface DiscoveryRun {
  id: string
  projectId: string
  connectionId: string
  baseUrl: string
  status: DiscoveryRunStatus
  limitsJson: { maxPages: number; maxDepth: number }
  summaryJson: {
    endpointsAdded: number
    endpointsSeen: number
    stoppedBy: 'PAGES' | 'TIME' | 'DATA' | null
    blockedHosts: string[]
    skippedLinks: string[]
  } | null
  errorSummary: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface StartDiscoveryPayload {
  connectionId: string
  environmentId: string
  startPaths: string[]
  maxPages: number
  maxDepth: number
}

export interface DiscoveredPage {
  id: string
  projectId: string
  url: string
  path: string
  title: string | null
  status: DiscoveredPageStatus
  httpStatus: number | null
  detail: string | null
  depth: number
  pageType: string | null
  moduleCandidate: string | null
}

export interface PageField {
  label: string | null
  name: string | null
  type: string
  required: boolean
}

export interface DiscoveredPageDetails extends DiscoveredPage {
  elementsJson: {
    headings: { level: number; text: string }[]
    links: { text: string; url: string; external: boolean }[]
    buttons: string[]
    forms: { name: string | null; method: string; action: string | null; fields: PageField[]; buttons: string[] }[]
    fields: PageField[]
    landmarks: { role: string; name: string | null }[]
  } | null
}

export type ApplicationModule =
  | 'Authentication'
  | 'User Management'
  | 'Profile Management'
  | 'Product Catalog'
  | 'Search'
  | 'Shopping Cart'
  | 'Checkout'
  | 'Payments'
  | 'Orders'
  | 'Admin'
  | 'Support'

export type TestType =
  | 'FUNCTIONAL'
  | 'API'
  | 'NEGATIVE'
  | 'EDGE_CASE'
  | 'INTEGRATION'
  | 'REGRESSION'
  | 'BROWSER_UI'
  | 'ACCESSIBILITY'
  | 'LOAD'
  | 'STRESS'
  | 'SPIKE'
  | 'SOAK'
  | 'CAPACITY'

export type RequirementStatus = 'DRAFT' | 'APPROVED' | 'ARCHIVED'

export interface ModuleEvidence {
  module: ApplicationModule
  basis: 'DISCOVERED' | 'ASSUMPTION'
  pageCount: number
  endpointCount: number
  pages: { id: string; path: string; title: string | null }[]
  endpoints: { id: string; method: HttpMethod; path: string }[]
}

export interface ScopedModule extends ModuleEvidence {
  decision: 'SELECTED' | 'SUGGESTED' | 'DECLINED'
  reason: string
}

export interface Requirement {
  id: string
  projectId: string
  description: string
  modules: ApplicationModule[]
  declinedModules: ApplicationModule[]
  suggestedModules: ApplicationModule[]
  testTypes: TestType[]
  status: RequirementStatus
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface RequirementDetails extends Requirement {
  analysis: { modules: ScopedModule[]; questions: string[] }
}

export interface RequirementPayload {
  description: string
  modules: ApplicationModule[]
  testTypes: TestType[]
}

export type TestCaseStatus = 'DRAFT' | 'APPROVED' | 'REJECTED' | 'ARCHIVED'
export type TestCasePriority = 'HIGH' | 'MEDIUM' | 'LOW'
export type TestCaseAuthor = 'AI' | 'TEMPLATE' | 'DEVELOPER'
export type StepAction = 'OPEN' | 'CLICK' | 'FILL' | 'SELECT' | 'CHECK' | 'REQUEST'
export type AssertionType =
  | 'URL_CONTAINS'
  | 'TITLE_CONTAINS'
  | 'TEXT_VISIBLE'
  | 'TEXT_NOT_VISIBLE'
  | 'ACCESSIBLE'
  | 'STATUS_IS'
  | 'BODY_HAS'
  | 'BODY_EQUALS'
  | 'RESPONDS_WITHIN_MS'

export interface TestStep {
  action: StepAction
  target?: string
  value?: string
  method?: HttpMethod
  path?: string
  /** JSON as text. */
  body?: string
}

export interface TestAssertion {
  type: AssertionType
  target?: string
  value?: string
}

export interface TestInput {
  name: string
  value: string
}

export interface TestCase {
  id: string
  projectId: string
  requirementId: string | null
  module: ApplicationModule
  title: string
  description: string | null
  type: TestType
  priority: TestCasePriority
  preconditionsJson: string[]
  inputDataJson: TestInput[]
  stepsJson: TestStep[]
  assertionsJson: TestAssertion[]
  expectedResult: string | null
  /** What discovery could not confirm. */
  assumptionsJson: string[]
  status: TestCaseStatus
  generatedBy: TestCaseAuthor
  rejectionReason: string | null
  reviewedAt: string | null
  createdAt: string
}

export interface TestCaseDetails extends TestCase {
  evidence: { kind: 'PAGE' | 'ENDPOINT'; label: string }[]
  /** Why it cannot be approved yet. */
  missing: string[]
}

export interface TestCasePayload {
  title: string
  description: string
  module: ApplicationModule
  type: TestType
  priority: TestCasePriority
  preconditions: string[]
  inputData: TestInput[]
  steps: TestStep[]
  assertions: TestAssertion[]
  expectedResult: string
}

export interface AiStatus {
  ready: boolean
  model: string
  problem: string | null
}

export interface PlanningRun {
  id: string
  projectId: string
  requirementId: string
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'
  configJson: { model: string }
  summaryJson: {
    created: number
    rejected: { title: string; reason: string }[]
    skipped: { module: string; reason: string }[]
    questions: string[]
  } | null
  errorSummary: string | null
}

export interface TemplateResult {
  created: { id: string; title: string }[]
  duplicates: number
}

export type TestRunStatus = 'QUEUED' | 'PREPARING' | 'RUNNING' | 'PASSED' | 'FAILED' | 'PARTIAL' | 'CANCELLED' | 'ERROR'
export type TestResultStatus = 'PASSED' | 'FAILED' | 'BLOCKED' | 'SKIPPED' | 'INCONCLUSIVE'

export interface TestRun {
  id: string
  projectId: string
  connectionId: string
  environmentId: string | null
  baseUrl: string
  status: TestRunStatus
  scopeJson: { modules: ApplicationModule[]; types: TestType[]; picked: boolean }
  configJson: { environmentName: string; environmentType: EnvironmentType }
  totalTests: number
  summaryJson: Record<'passed' | 'failed' | 'blocked' | 'skipped' | 'inconclusive', number> | null
  errorSummary: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface StartedTestRun extends TestRun {
  /** Approved tests that match the choice but cannot run there. */
  leftOut: { title: string; reason: string }[]
}

export interface StartTestRunPayload {
  connectionId: string
  environmentId: string
  testCaseIds?: string[]
  modules?: ApplicationModule[]
  types?: TestType[]
  confirmProduction?: boolean
}

export interface Evidence {
  id: string
  kind: 'SCREENSHOT' | 'TRACE' | 'LOG'
  sizeBytes: number
}

export interface FailureAnalysis {
  status: 'QUEUED' | 'COMPLETED' | 'FAILED'
  model: string
  observed?: string
  possibleCauses?: string[]
  severity?: 'HIGH' | 'MEDIUM' | 'LOW'
  nextSteps?: string[]
  error?: string
}

export interface TestResult {
  id: string
  testCaseId: string | null
  /** The test as it was approved. */
  snapshotJson: {
    title: string
    module: ApplicationModule
    type: TestType
    steps: TestStep[]
    assertions: TestAssertion[]
  }
  /** Null until the test has ended. */
  status: TestResultStatus | null
  attempts: number
  durationMs: number | null
  errorSummary: string | null
  metricsJson: {
    steps: { ok: boolean; durationMs: number; detail: string | null }[]
    checks: { ok: boolean; detail: string | null }[]
  } | null
  aiAnalysisJson: FailureAnalysis | null
  evidence: Evidence[]
}

export type PerformanceType = 'LOAD' | 'STRESS' | 'SPIKE' | 'SOAK' | 'CAPACITY'
export type PerformanceRunStatus = 'QUEUED' | 'RUNNING' | 'PASSED' | 'FAILED' | 'CANCELLED' | 'ERROR'

export interface LoadRequest {
  endpointId: string
  method: HttpMethod
  path: string
  /** The path with its values, and the query. */
  url: string
  body: string | null
}

export interface LoadThresholds {
  p95Ms: number
  maxErrorPercent: number
}

export interface PerformanceConfig {
  environmentName: string
  environmentType: EnvironmentType
  virtualUsers: number
  requestsPerSecond: number
  rampUpSeconds: number
  durationSeconds: number
  thinkTimeMs: number
  requestsPerUser: number | null
  thresholds: LoadThresholds
  requests: LoadRequest[]
  signIn: LoadRequest | null
}

export interface PerformanceRun {
  id: string
  projectId: string
  connectionId: string
  environmentId: string | null
  baseUrl: string
  type: PerformanceType
  status: PerformanceRunStatus
  configJson: PerformanceConfig
  bestStep: PerformanceResults['bestStep']
  errorSummary: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

type LoadRequestPayload = { endpointId: string; url: string; body?: string }

export interface StartPerformanceRunPayload {
  connectionId: string
  environmentId: string
  type: PerformanceType
  virtualUsers: number
  durationSeconds: number
  rampUpSeconds: number
  requestsPerSecond: number
  thinkTimeMs: number
  requestsPerUser?: number
  thresholds: LoadThresholds
  requests: LoadRequestPayload[]
  signIn?: LoadRequestPayload
  confirmProduction?: boolean
}

/** Times are null when no request was answered. */
export interface LoadStats {
  requests: number
  failed: number
  timeouts: number
  errorPercent: number
  requestsPerSecond: number
  averageMs: number | null
  p50Ms: number | null
  p90Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
  maxMs: number | null
}

export interface PerformanceResults {
  totals: LoadStats & { receivedBytes: number }
  steps: (LoadStats & { users: number; fromSecond: number; toSecond: number; passed: boolean })[]
  endpoints: (LoadStats & { method: HttpMethod; path: string; steps: (LoadStats & { passed: boolean })[] })[]
  timeline: { second: number; users: number; requests: number; failed: number; p95Ms: number | null }[]
  bestStep: { users: number; requestsPerSecond: number } | null
  degradedAtUsers: number | null
  firstDegraded: { method: HttpMethod; path: string; users: number } | null
  stoppedEarly: string | null
  generator: { version: string; cpus: number; memoryMb: number }
}

export interface PerformanceRunResults {
  status: PerformanceRunStatus
  /** Partial while the run is active. */
  resultsJson: PerformanceResults | null
  aiAnalysisJson: FailureAnalysis | null
  evidence: { id: string; sizeBytes: number }[]
}

/** `approved` is the sum of the others. */
export type TestCounts = Record<'approved' | 'passed' | 'failed' | 'blocked' | 'inconclusive' | 'notRun', number>

export interface ReportEnvironment {
  id: string
  name: string
  type: EnvironmentType
  baseUrl: string
  connectionName: string
}

export interface ReportPerformanceRun extends Pick<PerformanceRun, 'id' | 'type' | 'status' | 'baseUrl' | 'createdAt'> {
  environmentName: string
  virtualUsers: number
  totals: PerformanceResults['totals']
  bestStep: PerformanceResults['bestStep']
  degradedAtUsers: PerformanceResults['degradedAtUsers']
  firstDegraded: PerformanceResults['firstDegraded']
}

export interface ReportTestRun
  extends Pick<TestRun, 'id' | 'status' | 'baseUrl' | 'totalTests' | 'summaryJson' | 'startedAt' | 'completedAt' | 'createdAt'> {
  environmentName: string
}

export interface EndpointHealth {
  method: HttpMethod
  path: string
  passed: number
  failed: number
  /** Blocked or inconclusive. */
  unclear: number
  performance: { runId: string; testedAt: string; p95Ms: number | null; errorPercent: number; passed: boolean } | null
}

export interface ReportSummary {
  generatedAt: string
  projectName: string
  environments: ReportEnvironment[]
  /** Null before the first run. */
  environment: ReportEnvironment | null
  tests: TestCounts
  modules: (TestCounts & { module: ApplicationModule })[]
  problems: {
    testCaseId: string
    title: string
    module: ApplicationModule
    type: TestType
    status: TestResultStatus
    errorSummary: string | null
    testRunId: string
    testedAt: string
  }[]
  endpoints: EndpointHealth[]
  totalEndpoints: number
  performance: ReportPerformanceRun | null
}

export interface ReportHistory {
  /** The newest first. */
  testRuns: ReportTestRun[]
  performanceRuns: ReportPerformanceRun[]
  frequentFailures: { testCaseId: string; title: string; runs: number; failed: number }[]
}

export type TestChange = 'BROKEN' | 'FIXED' | 'UNCLEAR' | 'ADDED' | 'REMOVED' | 'SAME'

export interface ComparedTest {
  title: string
  module: string
  change: TestChange
  from: TestResultStatus | null
  to: TestResultStatus | null
  fromDurationMs: number | null
  toDurationMs: number | null
  edited: boolean
}

type ComparedStats = { p95Ms: number | null; errorPercent: number } | null

export interface PerformanceComparison {
  from: ReportPerformanceRun
  to: ReportPerformanceRun
  sameLoad: boolean
  endpoints: { method: string; path: string; from: ComparedStats; to: ComparedStats }[]
}

export interface ReportOverview {
  projects: { id: string; name: string; lastRunAt: string | null; tests: TestCounts }[]
  recentRuns: {
    kind: 'TEST' | 'PERFORMANCE'
    id: string
    projectId: string
    projectName: string
    environmentName: string
    status: TestRunStatus | PerformanceRunStatus
    createdAt: string
  }[]
}

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  limit: number
}

export interface ApiMessage {
  message: string | string[]
  error?: string
  statusCode?: number
}

export type Account = Pick<User, 'id' | 'name' | 'email' | 'role' | 'status' | 'createdAt'> & { projectCount: number }

export type AdminProject = Project & { owner: Pick<User, 'id' | 'name' | 'email' | 'status'> }

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE'

export interface AuditLog {
  id: string
  createdAt: string
  action: AuditAction
  entityType: string
  entityId: string
  safeMetadata: Record<string, unknown> | null
  actor?: Pick<User, 'id' | 'name' | 'email'> | null
  project?: Pick<Project, 'id' | 'name'> | null
}

export type RunKind = 'DISCOVERY' | 'PLANNING' | 'TEST' | 'PERFORMANCE'

export interface AdminSummary {
  users: { active: number; disabled: number }
  projects: { active: number; archived: number }
  runs: { kind: RunKind; total: number; lastWeek: number; active: number; problemsLastDay: number }[]
}

export interface SystemStatus {
  checkedAt: string
  database: { ready: boolean }
  redis: { ready: boolean }
  /** Null when it cannot be known because Redis does not answer. */
  worker: { ready: boolean | null }
  ai: AiStatus
  queues: { name: string; waiting: number; active: number; hasWorker: boolean }[]
  /** This hour and the one before, the slowest first. Null without Redis. */
  latency: { route: string; requests: number; errors: number; p95Ms: number | null }[] | null
}
