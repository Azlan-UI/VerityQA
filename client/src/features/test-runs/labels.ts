import type { TestResult, TestResultStatus, TestRun, TestRunStatus } from '../../types/api'

type Badge = { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }

export const RUN_STATUS: Record<TestRunStatus, Badge> = {
  QUEUED: { label: 'Waiting', tone: 'neutral' },
  PREPARING: { label: 'Preparing', tone: 'neutral' },
  RUNNING: { label: 'Running', tone: 'warning' },
  PASSED: { label: 'Passed', tone: 'success' },
  PARTIAL: { label: 'Partly passed', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  ERROR: { label: 'Error', tone: 'danger' },
}

export const RESULT_STATUS: Record<TestResultStatus, Badge & { meaning: string }> = {
  PASSED: { label: 'Passed', tone: 'success', meaning: 'Every check held.' },
  FAILED: { label: 'Failed', tone: 'danger', meaning: 'A check was wrong.' },
  BLOCKED: { label: 'Blocked', tone: 'warning', meaning: 'The test could not start.' },
  INCONCLUSIVE: { label: 'Inconclusive', tone: 'warning', meaning: 'The test started but could not finish.' },
  SKIPPED: { label: 'Skipped', tone: 'neutral', meaning: 'The run ended before this test.' },
}

export const isActive = ({ status }: TestRun) => status === 'QUEUED' || status === 'PREPARING' || status === 'RUNNING'

export const canExplain = ({ status }: TestResult) => status === 'FAILED' || status === 'INCONCLUSIVE'

export const countTests = (n: number) => `${n} test${n === 1 ? '' : 's'}`

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`
}

export function summarize({ summaryJson }: Pick<TestRun, 'summaryJson'>): string {
  if (!summaryJson) return ''
  const { passed, failed, blocked, inconclusive, skipped } = summaryJson
  return [
    passed && `${passed} passed`,
    failed && `${failed} failed`,
    blocked && `${blocked} blocked`,
    inconclusive && `${inconclusive} inconclusive`,
    skipped && `${skipped} skipped`,
  ]
    .filter(Boolean)
    .join(', ')
}
