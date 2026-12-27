import type {
  Account,
  AdminProject,
  AdminSummary,
  AiStatus,
  AuditLog,
  SystemStatus,
  UserRole,
  UserStatus,
  PlanningRun,
  StartedTestRun,
  StartTestRunPayload,
  TestResult,
  TestRun,
  PerformanceRun,
  PerformanceRunResults,
  ComparedTest,
  PerformanceComparison,
  ReportHistory,
  ReportOverview,
  ReportSummary,
  StartPerformanceRunPayload,
  TemplateResult,
  TestCase,
  TestCaseDetails,
  TestCasePayload,
  DiscoveredPage,
  DiscoveredPageDetails,
  DiscoveredPageStatus,
  DiscoveryRun,
  Paginated,
  StartDiscoveryPayload,
  ApiEndpointDetails,
  ApiImportResult,
  ApiMessage,
  AuthResponse,
  PendingRegistration,
  Connection,
  ConnectionKind,
  ConnectionStatus,
  Environment,
  EnvironmentStatus,
  EnvironmentType,
  HttpMethod,
  ModuleEvidence,
  PaginatedApiEndpoints,
  PaginatedConnections,
  PaginatedProjects,
  Project,
  ProjectStatus,
  Requirement,
  RequirementDetails,
  RequirementPayload,
  RequirementStatus,
  User,
} from '../types/api'
import { markAwake, waitUntilAwake } from './serverWaking'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(
  /\/+$/,
  '',
)
const SESSION_HINT = 'verityqa_signed_in'
/** A little longer than the server's own limit, whose message says more. */
const TIMEOUT_MS = 35_000
/** Recordings of a test can be many megabytes, which takes minutes on a slow connection. */
const FILE_TIMEOUT_MS = 5 * 60_000
const RETRY_MS = 500
const SERVER_DOWN = "VerityQA's server is not answering. Check that it is running, then try again."
const TOO_SLOW = 'The server took too long to answer. Look whether the change was made before you try again.'

/** Sent to the window after a project was created, changed or archived. */
export const PROJECTS_CHANGED = 'projects:changed'

/** Sent to the window after the server accepted any change. */
export const DATA_CHANGED = 'data:changed'

export class ApiError extends Error {
  readonly status?: number
  readonly details?: unknown

  constructor(message: string, status?: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

/**
 * Whether this browser has signed in. The session itself is in a cookie that no
 * script can read; this only saves visitors a request that must fail.
 */
export function hasSession(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT) !== null
  } catch {
    return false
  }
}

export function rememberSession(isSignedIn: boolean) {
  try {
    localStorage.removeItem('verityqa_access_token') // Used by older versions.
    if (isSignedIn) localStorage.setItem(SESSION_HINT, '1')
    else localStorage.removeItem(SESSION_HINT)
  } catch {
    // Without storage, the person signs in again after a reload.
  }
}

function getMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const msg = (data as ApiMessage).message
    if (Array.isArray(msg)) return msg.join(', ')
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

function parse(text: string): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const isTimeout = (error: unknown) => error instanceof DOMException && error.name === 'TimeoutError'

/** crypto.randomUUID() is missing on addresses without HTTPS. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

async function send(path: string, init: RequestInit = {}, auth = true, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  const hasBody = init.body !== undefined
  // The browser sets the multipart boundary for form data itself.
  if (hasBody && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  // The server does a request with the same key only once, so it can be repeated.
  if (auth && init.method === 'POST') headers.set('Idempotency-Key', newKey())

  const attempt = () =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: AbortSignal.timeout(timeoutMs),
    })
  await waitUntilAwake(`${API_BASE_URL}/health/db`)
  const mayRepeat = auth && (init.method === undefined || init.method === 'POST')
  const response = await attempt()
    .catch(async (error: unknown) => {
      if (!mayRepeat || isTimeout(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
      return attempt()
    })
    .catch((error: unknown) => {
      throw new ApiError(isTimeout(error) ? TOO_SLOW : SERVER_DOWN)
    })
  if (![502, 503, 504].includes(response.status)) markAwake()
  if (!response.ok) {
    const data = parse(await response.text())
    if (response.status === 401 && auth) {
      rememberSession(false)
      window.dispatchEvent(new Event('auth:unauthorized'))
    }
    throw new ApiError(
      // Without the API, the development server or a proxy answers with an empty 502.
      getMessage(data, [502, 504].includes(response.status) ? SERVER_DOWN : `Request failed with status ${response.status}`),
      response.status,
      data,
    )
  }

  if (auth && init.method && init.method !== 'GET') window.dispatchEvent(new Event(DATA_CHANGED))
  return response
}

async function request<T>(path: string, init?: RequestInit, auth?: boolean): Promise<T> {
  const response = await send(path, init, auth)
  return parse(await response.text()) as T
}

export const authApi = {
  register(payload: { name: string; email: string; password: string }) {
    return request<AuthResponse | PendingRegistration>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    )
  },
  confirmRegistration(payload: { registrationId: string; code: string }) {
    return request<AuthResponse>(
      '/auth/register/confirm',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    )
  },
  options() {
    return request<{ googleClientId: string | null }>('/auth/options', undefined, false)
  },
  google(payload: { credential: string; nonce: string }) {
    return request<AuthResponse>(
      '/auth/google',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    )
  },
  login(payload: { email: string; password: string }) {
    return request<AuthResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    )
  },
  logout() {
    return request<{ message: string }>('/auth/logout', { method: 'POST' }, false)
  },
  me() {
    return request<User>('/users/me')
  },
}

export interface ListProjectsParams {
  search?: string
  status?: ProjectStatus | ''
  page?: number
  limit?: number
}

async function changeProject<T>(path: string, init: RequestInit): Promise<T> {
  const result = await request<T>(path, init)
  window.dispatchEvent(new Event(PROJECTS_CHANGED))
  return result
}

export const projectsApi = {
  list(params: ListProjectsParams = {}) {
    const q = new URLSearchParams()
    if (params.search?.trim()) q.set('search', params.search.trim())
    if (params.status) q.set('status', params.status)
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    const suffix = q.toString() ? `?${q.toString()}` : ''
    return request<PaginatedProjects>(`/projects${suffix}`)
  },
  get(id: string) {
    return request<Project>(`/projects/${id}`)
  },
  create(payload: { name: string; description?: string; status?: ProjectStatus }) {
    return changeProject<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  update(
    id: string,
    payload: { name?: string; description?: string | null; status?: ProjectStatus },
  ) {
    return changeProject<Project>(`/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },
  remove(id: string) {
    return changeProject<{ message: string }>(`/projects/${id}`, { method: 'DELETE' })
  },
  removePermanently(id: string) {
    return changeProject<{ message: string }>(`/projects/${id}/permanent`, { method: 'DELETE' })
  },
}

interface ConnectionFields {
  name: string
  kind: ConnectionKind
  allowedHosts: string[]
}

interface EnvironmentFields {
  name: string
  type: EnvironmentType
  baseUrl: string
}

function connectionPath(projectId: string, connectionId: string) {
  return `/projects/${projectId}/connections/${connectionId}`
}

function environmentPath(projectId: string, connectionId: string, environmentId: string) {
  return `${connectionPath(projectId, connectionId)}/environments/${environmentId}`
}

export const connectionsApi = {
  list(projectId: string, params: { page: number; limit: number }) {
    return request<PaginatedConnections>(
      `/projects/${projectId}/connections?page=${params.page}&limit=${params.limit}`,
    )
  },
  create(projectId: string, payload: ConnectionFields & { authorizationConfirmed: boolean }) {
    return request<Connection>(`/projects/${projectId}/connections`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  update(
    projectId: string,
    connectionId: string,
    payload: Partial<ConnectionFields> & { status?: ConnectionStatus },
  ) {
    return request<Connection>(connectionPath(projectId, connectionId), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },
  archive(projectId: string, connectionId: string) {
    return request<{ message: string }>(connectionPath(projectId, connectionId), { method: 'DELETE' })
  },
  createEnvironment(projectId: string, connectionId: string, payload: EnvironmentFields) {
    return request<Environment>(`${connectionPath(projectId, connectionId)}/environments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  updateEnvironment(
    projectId: string,
    connectionId: string,
    environmentId: string,
    payload: Partial<EnvironmentFields> & { status?: EnvironmentStatus; confirmProduction?: boolean },
  ) {
    return request<Environment>(environmentPath(projectId, connectionId, environmentId), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },
  removeEnvironment(projectId: string, connectionId: string, environmentId: string) {
    return request<{ message: string }>(environmentPath(projectId, connectionId, environmentId), {
      method: 'DELETE',
    })
  },
  setCredentials(
    projectId: string,
    connectionId: string,
    environmentId: string,
    payload: { username: string; password: string },
  ) {
    return request<Environment>(
      `${environmentPath(projectId, connectionId, environmentId)}/credentials`,
      { method: 'PUT', body: JSON.stringify(payload) },
    )
  },
  verifyOwnership(projectId: string, connectionId: string, environmentId: string) {
    return request<{ environment: Environment; problem: string | null }>(
      `${environmentPath(projectId, connectionId, environmentId)}/verification`,
      { method: 'POST' },
    )
  },
  removeCredentials(projectId: string, connectionId: string, environmentId: string) {
    return request<Environment>(
      `${environmentPath(projectId, connectionId, environmentId)}/credentials`,
      { method: 'DELETE' },
    )
  },
}

export const apiImportsApi = {
  importFile(projectId: string, connectionId: string, file: File) {
    const body = new FormData()
    body.append('connectionId', connectionId)
    body.append('file', file)
    return request<ApiImportResult>(`/projects/${projectId}/api-imports`, { method: 'POST', body })
  },
  list(
    projectId: string,
    params: { search: string; method: HttpMethod | ''; connectionId: string; page: number; limit: number },
  ) {
    const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) })
    if (params.search) query.set('search', params.search)
    if (params.method) query.set('method', params.method)
    if (params.connectionId) query.set('connectionId', params.connectionId)
    return request<PaginatedApiEndpoints>(`/projects/${projectId}/api-endpoints?${query}`)
  },
  get(projectId: string, endpointId: string) {
    return request<ApiEndpointDetails>(`/projects/${projectId}/api-endpoints/${endpointId}`)
  },
}

export const discoveryApi = {
  start(projectId: string, payload: StartDiscoveryPayload) {
    return request<DiscoveryRun>(`/projects/${projectId}/discovery-runs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  cancel(projectId: string, runId: string) {
    return request<DiscoveryRun>(`/projects/${projectId}/discovery-runs/${runId}/cancel`, { method: 'POST' })
  },
  listRuns(projectId: string) {
    return request<Paginated<DiscoveryRun>>(`/projects/${projectId}/discovery-runs?limit=50`)
  },
  listPages(
    projectId: string,
    params: { runId: string; search: string; status: DiscoveredPageStatus | ''; page: number; limit: number },
  ) {
    const query = new URLSearchParams({ runId: params.runId, page: String(params.page), limit: String(params.limit) })
    if (params.search) query.set('search', params.search)
    if (params.status) query.set('status', params.status)
    return request<Paginated<DiscoveredPage>>(`/projects/${projectId}/discovered-pages?${query}`)
  },
  getPage(projectId: string, pageId: string) {
    return request<DiscoveredPageDetails>(`/projects/${projectId}/discovered-pages/${pageId}`)
  },
}

export const requirementsApi = {
  listModules(projectId: string) {
    return request<ModuleEvidence[]>(`/projects/${projectId}/modules`)
  },
  list(projectId: string, params: { search: string; status: RequirementStatus | ''; page: number; limit: number }) {
    const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) })
    if (params.search) query.set('search', params.search)
    if (params.status) query.set('status', params.status)
    return request<Paginated<Requirement>>(`/projects/${projectId}/requirements?${query}`)
  },
  get(projectId: string, id: string) {
    return request<RequirementDetails>(`/projects/${projectId}/requirements/${id}`)
  },
  create(projectId: string, payload: RequirementPayload) {
    return request<RequirementDetails>(`/projects/${projectId}/requirements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  update(
    projectId: string,
    id: string,
    payload: Partial<RequirementPayload & Pick<Requirement, 'declinedModules'>>,
  ) {
    return request<RequirementDetails>(`/projects/${projectId}/requirements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  },
  approve(projectId: string, id: string) {
    return request<RequirementDetails>(`/projects/${projectId}/requirements/${id}/approve`, { method: 'POST' })
  },
  archive(projectId: string, id: string) {
    return request<ApiMessage>(`/projects/${projectId}/requirements/${id}`, { method: 'DELETE' })
  },
}

export interface ListTestCasesParams {
  search?: string
  status?: string
  type?: string
  module?: string
  generatedBy?: string
  requirementId?: string
  page: number
  limit: number
}

export const testCasesApi = {
  list(projectId: string, params: ListTestCasesParams) {
    const query = new URLSearchParams()
    for (const [name, value] of Object.entries(params)) {
      if (value) query.set(name, String(value))
    }
    return request<Paginated<TestCase>>(`/projects/${projectId}/test-cases?${query}`)
  },
  get(id: string) {
    return request<TestCaseDetails>(`/test-cases/${id}`)
  },
  create(projectId: string, payload: TestCasePayload & { requirementId?: string }) {
    return request<TestCaseDetails>(`/projects/${projectId}/test-cases`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  update(id: string, payload: TestCasePayload) {
    return request<TestCaseDetails>(`/test-cases/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
  },
  approve(id: string) {
    return request<TestCaseDetails>(`/test-cases/${id}/approve`, { method: 'POST' })
  },
  reject(id: string, reason: string) {
    return request<TestCaseDetails>(`/test-cases/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) })
  },
  archive(id: string) {
    return request<ApiMessage>(`/test-cases/${id}`, { method: 'DELETE' })
  },
}

export const planningApi = {
  status() {
    return request<AiStatus>('/ai/status')
  },
  async latestRun(projectId: string, requirementId: string) {
    const { items } = await request<Paginated<PlanningRun>>(
      `/projects/${projectId}/planning-runs?requirementId=${requirementId}&limit=1`,
    )
    return items.at(0) ?? null
  },
  start(projectId: string, requirementId: string) {
    return request<PlanningRun>(`/projects/${projectId}/requirements/${requirementId}/planning-runs`, { method: 'POST' })
  },
  cancel(projectId: string, runId: string) {
    return request<PlanningRun>(`/projects/${projectId}/planning-runs/${runId}/cancel`, { method: 'POST' })
  },
  useTemplates(projectId: string, requirementId: string) {
    return request<TemplateResult>(`/projects/${projectId}/requirements/${requirementId}/template-test-cases`, {
      method: 'POST',
    })
  },
}

async function loadFile(path: string): Promise<Blob> {
  const response = await send(path, {}, true, FILE_TIMEOUT_MS)
  return response.blob().catch(() => {
    throw new ApiError('The download was interrupted. Check your internet connection, then try again.')
  })
}

export const testRunsApi = {
  list(projectId: string, { status, page, limit }: { status: string; page: number; limit: number }) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) query.set('status', status)
    return request<Paginated<TestRun>>(`/projects/${projectId}/test-runs?${query}`)
  },
  start(projectId: string, payload: StartTestRunPayload) {
    return request<StartedTestRun>(`/projects/${projectId}/test-runs`, { method: 'POST', body: JSON.stringify(payload) })
  },
  get(id: string) {
    return request<TestRun>(`/test-runs/${id}`)
  },
  results(id: string) {
    return request<TestResult[]>(`/test-runs/${id}/results`)
  },
  cancel(id: string) {
    return request<TestRun>(`/test-runs/${id}/cancel`, { method: 'POST' })
  },
  explain(resultId: string) {
    return request<TestResult>(`/test-results/${resultId}/analysis`, { method: 'POST' })
  },
  loadEvidence(id: string) {
    return loadFile(`/evidence/${id}`)
  },
  loadCsv(id: string) {
    return loadFile(`/test-runs/${id}/results.csv`)
  },
}

export const performanceApi = {
  list(projectId: string, { status, page, limit }: { status: string; page: number; limit: number }) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) query.set('status', status)
    return request<Paginated<PerformanceRun>>(`/projects/${projectId}/performance-runs?${query}`)
  },
  start(projectId: string, payload: StartPerformanceRunPayload) {
    return request<PerformanceRun>(`/projects/${projectId}/performance-runs`, { method: 'POST', body: JSON.stringify(payload) })
  },
  get(id: string) {
    return request<PerformanceRun>(`/performance-runs/${id}`)
  },
  results(id: string) {
    return request<PerformanceRunResults>(`/performance-runs/${id}/results`)
  },
  cancel(id: string) {
    return request<PerformanceRun>(`/performance-runs/${id}/cancel`, { method: 'POST' })
  },
  explain(id: string) {
    return request<PerformanceRunResults>(`/performance-runs/${id}/analysis`, { method: 'POST' })
  },
  loadCsv(id: string) {
    return loadFile(`/performance-runs/${id}/results.csv`)
  },
}

/** An empty environment means the one that was tested last. */
const inEnvironment = (environmentId: string) => (environmentId ? `?${new URLSearchParams({ environmentId })}` : '')

export const reportsApi = {
  overview() {
    return request<ReportOverview>('/reports/overview')
  },
  summary(projectId: string, environmentId: string) {
    return request<ReportSummary>(`/projects/${projectId}/reports/summary${inEnvironment(environmentId)}`)
  },
  history(projectId: string, environmentId: string) {
    return request<ReportHistory>(`/projects/${projectId}/reports/history${inEnvironment(environmentId)}`)
  },
  compareTestRuns(projectId: string, from: string, to: string) {
    return request<{ tests: ComparedTest[] }>(
      `/projects/${projectId}/reports/test-run-comparison?${new URLSearchParams({ from, to })}`,
    )
  },
  comparePerformanceRuns(projectId: string, from: string, to: string) {
    return request<PerformanceComparison>(
      `/projects/${projectId}/reports/performance-comparison?${new URLSearchParams({ from, to })}`,
    )
  },
  loadTestsCsv(projectId: string, environmentId: string) {
    return loadFile(`/projects/${projectId}/reports/tests.csv${inEnvironment(environmentId)}`)
  },
}

/** Leaves empty values out. */
function toQuery(params: Record<string, string | number>) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value) query.set(name, String(value))
  }
  return query
}

export const adminApi = {
  summary() {
    return request<AdminSummary>('/admin/summary')
  },
  system() {
    return request<SystemStatus>('/admin/system')
  },
  users(params: { search: string; role: string; status: string; page: number; limit: number }) {
    return request<Paginated<Account>>(`/admin/users?${toQuery(params)}`)
  },
  setUserStatus(id: string, status: UserStatus) {
    return request<Account>(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
  },
  /** Never the account of the administrator who asks. */
  disableUsers(role: UserRole | 'ALL') {
    return request<{ disabled: number }>('/admin/users/disable', { method: 'POST', body: JSON.stringify({ role }) })
  },
  deleteUser(id: string) {
    return request<{ message: string }>(`/admin/users/${id}`, { method: 'DELETE' })
  },
  projects(params: { search: string; status: string; page: number; limit: number }) {
    return request<Paginated<AdminProject>>(`/admin/projects?${toQuery(params)}`)
  },
  setProjectStatus(id: string, status: ProjectStatus) {
    return request<Project>(`/admin/projects/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
  },
  auditLogs(params: {
    actorId: string
    action: string
    entityType: string
    from: string
    to: string
    page: number
    limit: number
  }) {
    return request<Paginated<AuditLog>>(`/admin/audit-logs?${toQuery(params)}`)
  },
}
