import type { EndpointHealth, PerformanceResults, ReportHistory, ReportPerformanceRun, ReportSummary, ReportTestRun, TestResult } from '../../types/api'

/**
 * A made-up report on a shop that does not exist. It has the shape of the real answers of the
 * API, so the public page shows it with the same components as a real report.
 */
const HOUR = 3_600_000
const opened = Date.now()
const hoursAgo = (hours: number, laterMs = 0) => new Date(opened - hours * HOUR + laterMs).toISOString()

const baseUrl = 'https://staging.corner-shop.example'
const environmentName = 'Staging'
const environment = { id: 'staging', name: environmentName, type: 'STAGING', baseUrl, connectionName: 'Shop website' } as const

const testRun = (id: string, ageHours: number, passed: number, failed: number, durationMs: number): ReportTestRun => ({
  id,
  status: failed > 0 ? 'PARTIAL' : 'PASSED',
  baseUrl,
  environmentName,
  totalTests: passed + failed,
  summaryJson: { passed, failed, blocked: 0, skipped: 0, inconclusive: 0 },
  startedAt: hoursAgo(ageHours, 2_000),
  completedAt: hoursAgo(ageHours, 2_000 + durationMs),
  createdAt: hoursAgo(ageHours),
})

const totals = (seconds: number, requests: number, failed: number, p95Ms: number): PerformanceResults['totals'] => ({
  requests,
  failed,
  timeouts: 0,
  errorPercent: Math.round((failed / requests) * 1000) / 10,
  requestsPerSecond: Math.round((requests / seconds) * 10) / 10,
  averageMs: Math.round(p95Ms * 0.45),
  p50Ms: Math.round(p95Ms * 0.4),
  p90Ms: Math.round(p95Ms * 0.85),
  p95Ms,
  p99Ms: Math.round(p95Ms * 1.4),
  maxMs: Math.round(p95Ms * 2.1),
  receivedBytes: requests * 14_200,
})

const performanceRuns: ReportPerformanceRun[] = [
  {
    id: 'load-3', type: 'STRESS', status: 'FAILED', baseUrl, environmentName, createdAt: hoursAgo(26), virtualUsers: 40,
    totals: totals(120, 4_318, 35, 642),
    bestStep: { users: 30, requestsPerSecond: 37.2 },
    degradedAtUsers: 40,
    firstDegraded: { method: 'POST', path: '/api/cart', users: 40 },
  },
  {
    id: 'load-2', type: 'LOAD', status: 'PASSED', baseUrl, environmentName, createdAt: hoursAgo(74), virtualUsers: 20,
    totals: totals(60, 1_562, 0, 231),
    bestStep: { users: 20, requestsPerSecond: 26 },
    degradedAtUsers: null,
    firstDegraded: null,
  },
  {
    id: 'load-1', type: 'LOAD', status: 'PASSED', baseUrl, environmentName, createdAt: hoursAgo(146), virtualUsers: 20,
    totals: totals(60, 1_497, 3, 287),
    bestStep: { users: 20, requestsPerSecond: 25 },
    degradedAtUsers: null,
    firstDegraded: null,
  },
]

const endpoint = (method: EndpointHealth['method'], path: string, passed: number, failed: number, p95Ms?: number, errorPercent = 0): EndpointHealth => ({
  method, path, passed, failed, unclear: 0,
  performance: p95Ms === undefined ? null : { runId: 'load-3', testedAt: hoursAgo(26), p95Ms, errorPercent, passed: p95Ms <= 500 },
})

const counts = (passed: number, failed = 0) => ({ approved: passed + failed, passed, failed, blocked: 0, inconclusive: 0, notRun: 0 })

const CART = 'Adding a second item updates the cart total'
const DISCOUNT = 'An unknown discount code is refused'

export const SAMPLE_SUMMARY: ReportSummary = {
  generatedAt: hoursAgo(0),
  projectName: 'Corner Shop',
  environments: [environment],
  environment,
  tests: counts(16, 2),
  modules: [
    { module: 'Authentication', ...counts(4) },
    { module: 'Checkout', ...counts(2, 1) },
    { module: 'Product Catalog', ...counts(4) },
    { module: 'Search', ...counts(2) },
    { module: 'Shopping Cart', ...counts(4, 1) },
  ],
  problems: [
    { testCaseId: 'discount', title: DISCOUNT, module: 'Checkout', type: 'NEGATIVE', status: 'FAILED', errorSummary: 'Status is 4xx. The status was 500', testRunId: 'run-5', testedAt: hoursAgo(2) },
    { testCaseId: 'cart', title: CART, module: 'Shopping Cart', type: 'FUNCTIONAL', status: 'FAILED', errorSummary: 'Page shows "Total: 49.98". The text was not on the page', testRunId: 'run-5', testedAt: hoursAgo(2) },
  ],
  endpoints: [
    endpoint('POST', '/api/discounts', 0, 1),
    endpoint('POST', '/api/cart', 2, 0, 912, 2.4),
    endpoint('GET', '/api/products', 2, 0, 318),
    endpoint('GET', '/api/search', 1, 0, 402),
  ],
  totalEndpoints: 14,
  performance: performanceRuns[0],
}

export const SAMPLE_HISTORY: ReportHistory = {
  testRuns: [
    testRun('run-5', 2, 16, 2, 94_000),
    testRun('run-4', 27, 17, 1, 91_000),
    testRun('run-3', 51, 18, 0, 88_000),
    testRun('run-2', 99, 14, 1, 73_000),
    testRun('run-1', 147, 11, 1, 62_000),
  ],
  performanceRuns,
  frequentFailures: [
    { testCaseId: 'cart', title: CART, runs: 5, failed: 3 },
    { testCaseId: 'discount', title: DISCOUNT, runs: 3, failed: 2 },
  ],
}

/** The two failed tests of the newest run, as its page shows them. */
export const SAMPLE_RESULTS: TestResult[] = [
  {
    id: 'result-cart', testCaseId: 'cart', status: 'FAILED', attempts: 1, durationMs: 2_340, evidence: [],
    errorSummary: 'Page shows "Total: 49.98". The text was not on the page',
    snapshotJson: {
      title: CART, module: 'Shopping Cart', type: 'FUNCTIONAL',
      steps: [{ action: 'OPEN', path: '/products/desk-lamp' }, { action: 'CLICK', target: 'Add to cart' }, { action: 'CLICK', target: 'Add to cart' }, { action: 'OPEN', path: '/cart' }],
      assertions: [{ type: 'TEXT_VISIBLE', value: '2 items' }, { type: 'TEXT_VISIBLE', value: 'Total: 49.98' }],
    },
    metricsJson: {
      steps: [{ ok: true, durationMs: 612, detail: null }, { ok: true, durationMs: 184, detail: null }, { ok: true, durationMs: 171, detail: null }, { ok: true, durationMs: 488, detail: null }],
      checks: [{ ok: true, detail: null }, { ok: false, detail: 'The text was not on the page' }],
    },
    aiAnalysisJson: {
      status: 'COMPLETED', model: 'qwen3.5:4b', severity: 'HIGH',
      observed: 'Both clicks on "Add to cart" worked and the cart shows "2 items", but not the expected total.',
      possibleCauses: ['The total is calculated before the second item is added.', 'The total counts each product once and leaves out its quantity.'],
      nextSteps: ['Add two items by hand and compare the total with the price.', 'Check how the cart uses the quantity when it adds up the prices.'],
    },
  },
  {
    id: 'result-discount', testCaseId: 'discount', status: 'FAILED', attempts: 1, durationMs: 143, evidence: [],
    errorSummary: 'Status is 4xx. The status was 500',
    snapshotJson: {
      title: DISCOUNT, module: 'Checkout', type: 'NEGATIVE',
      steps: [{ action: 'REQUEST', method: 'POST', path: '/api/discounts', body: '{"code": "NOT-A-CODE"}' }],
      assertions: [{ type: 'STATUS_IS', value: '4xx' }, { type: 'RESPONDS_WITHIN_MS', value: '500' }],
    },
    metricsJson: {
      steps: [{ ok: true, durationMs: 143, detail: null }],
      checks: [{ ok: false, detail: 'The status was 500' }, { ok: true, detail: 'The answer took 143 ms' }],
    },
    aiAnalysisJson: null,
  },
]
