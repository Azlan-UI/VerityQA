import type { ReportPerformanceRun, ReportTestRun, TestChange, TestCounts } from '../../types/api'
import { countUsers, formatMs, formatRate, LOAD_TYPES } from '../performance/labels'
import { summarize } from '../test-runs/labels'

type Badge = { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }

export const CHANGES: Record<TestChange, Badge> = {
  BROKEN: { label: 'Broken', tone: 'danger' },
  FIXED: { label: 'Fixed', tone: 'success' },
  UNCLEAR: { label: 'Unclear', tone: 'warning' },
  ADDED: { label: 'Only in the second run', tone: 'neutral' },
  REMOVED: { label: 'Only in the first run', tone: 'neutral' },
  SAME: { label: 'No change', tone: 'neutral' },
}

/** One word for a group of tests. It is only good when every test has passed. */
export function describeQuality({ approved, passed, failed, notRun }: TestCounts): Badge {
  if (approved === 0) return { label: 'No approved tests', tone: 'neutral' }
  if (failed > 0) return { label: 'Failing', tone: 'danger' }
  if (passed === approved) return { label: 'All passed', tone: 'success' }
  if (notRun === approved) return { label: 'Not run', tone: 'neutral' }
  return { label: 'Incomplete', tone: 'warning' }
}

/** What a performance run showed. It speaks about that test only. */
export function describeLoad({ bestStep, degradedAtUsers, firstDegraded }: ReportPerformanceRun): string {
  const met = bestStep && `The pass mark was met with ${countUsers(bestStep.users)} (${formatRate(bestStep.requestsPerSecond)})`
  if (degradedAtUsers === null) return met ? `${met}, the highest load that was tested.` : 'No load could be judged.'
  const missed = met ? `${met} and missed with ${degradedAtUsers}.` : `The pass mark was already missed with ${countUsers(degradedAtUsers)}.`
  return firstDegraded ? `${missed} ${firstDegraded.method} ${firstDegraded.path} missed it first.` : missed
}

const formatDate = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export const nameTestRun = (run: ReportTestRun) => `${formatDate(run.createdAt)}: ${summarize(run)}`

export const namePerformanceRun = ({ createdAt, type, virtualUsers, totals }: ReportPerformanceRun) =>
  `${formatDate(createdAt)}: ${LOAD_TYPES[type].label}, ${countUsers(virtualUsers)}, ${formatMs(totals.p95Ms)}`
