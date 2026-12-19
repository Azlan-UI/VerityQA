import type { PerformanceConfig, PerformanceResults, PerformanceRun, PerformanceRunStatus, PerformanceType } from '../../types/api'

export const RUN_STATUS: Record<
  PerformanceRunStatus,
  { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }
> = {
  QUEUED: { label: 'Waiting', tone: 'neutral' },
  RUNNING: { label: 'Running', tone: 'warning' },
  PASSED: { label: 'Passed', tone: 'success' },
  FAILED: { label: 'Pass mark missed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  ERROR: { label: 'Error', tone: 'danger' },
}

/** `seconds` is the duration suggested for a first test. */
export const LOAD_TYPES: Record<PerformanceType, { label: string; meaning: string; seconds: number }> = {
  LOAD: { label: 'Load', meaning: 'Rises to all users and stays there.', seconds: 60 },
  STRESS: { label: 'Stress', meaning: 'Rises in up to 4 large steps.', seconds: 120 },
  SPIKE: { label: 'Spike', meaning: 'Jumps from a few users to all of them, and back.', seconds: 60 },
  SOAK: { label: 'Soak', meaning: 'Keeps all users for longer, to find slow leaks.', seconds: 600 },
  CAPACITY: {
    label: 'Capacity',
    meaning: 'Rises in up to 10 steps and ends after the first one that misses the pass mark.',
    seconds: 200,
  },
}

export const isActive = ({ status }: PerformanceRun) => status === 'QUEUED' || status === 'RUNNING'

export const countUsers = (n: number) => `${n} user${n === 1 ? '' : 's'}`

export const formatNumber = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 })

export const formatMs = (ms: number | null) => (ms === null ? 'No answer' : `${formatNumber(Math.round(ms))} ms`)

export const formatRate = (n: number) => `${formatNumber(n)} requests/s`

export const describePassMark = ({ thresholds }: PerformanceConfig) =>
  `95% of requests within ${formatMs(thresholds.p95Ms)}, at most ${thresholds.maxErrorPercent}% errors`

/** What an ended run showed. It speaks about this test only, never about production. */
export function describeOutcome(config: PerformanceConfig, results: PerformanceResults): string {
  const { bestStep, degradedAtUsers, firstDegraded, steps } = results
  if (degradedAtUsers === null) {
    if (!bestStep) return 'The run ended before any load could be judged.'
    const reached = steps.some(({ users }) => users === config.virtualUsers)
    return `Every tested load met the pass mark, up to ${countUsers(bestStep.users)} and ${formatRate(bestStep.requestsPerSecond)}. ${
      reached ? 'The limit is higher than this test went.' : 'The run ended before its highest load.'
    }`
  }
  const first = firstDegraded ? ` ${firstDegraded.method} ${firstDegraded.path} was the first endpoint to miss it.` : ''
  return bestStep
    ? `The pass mark was met with ${countUsers(bestStep.users)} (${formatRate(bestStep.requestsPerSecond)}) and missed with ${degradedAtUsers}.${first}`
    : `The pass mark was already missed at the lowest tested load, ${countUsers(degradedAtUsers)}.${first}`
}

/** With the rate limit reached, more users do not mean more load. */
export const wasHeldBack = (config: PerformanceConfig, { steps }: PerformanceResults) =>
  steps.some(({ requestsPerSecond }) => requestsPerSecond >= config.requestsPerSecond * 0.95)
