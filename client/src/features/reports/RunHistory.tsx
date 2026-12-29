import { useState } from 'react'
import { LineChart } from '../../components/charts/LineChart'
import { StatusBadge } from '../../components/common/StatusBadge'
import type { ReportHistory, ReportPerformanceRun, ReportTestRun } from '../../types/api'
import { countUsers, formatMs, formatNumber, LOAD_TYPES, RUN_STATUS as LOAD_STATUS } from '../performance/labels'
import { countTests, formatDuration, RUN_STATUS, summarize } from '../test-runs/labels'
import { PerformanceComparison, RunPicker, TestRunComparison } from './Comparison'
import { namePerformanceRun, nameTestRun } from './labels'
import { ReportLink } from './ReportLink'

interface TrendProps {
  title: string
  /** The newest first, like the tables. */
  runs: { createdAt: string }[]
  values: (number | null)[]
  format: (value: number) => string
}

/** One point for each run, from the oldest to the newest. */
function Trend({ title, runs, values, format }: TrendProps) {
  const [hovered, setHovered] = useState<number | null>(null)
  if (runs.length < 2) return null
  const dates = runs.map(({ createdAt }) => new Date(createdAt)).reverse()
  return (
    <LineChart
      title={title}
      positions={dates.map((_, index) => index)}
      end={dates.length - 1}
      axisEnds={[dates[0].toLocaleDateString(), dates[dates.length - 1].toLocaleDateString()]}
      describePosition={(index) => dates[index].toLocaleString()}
      series={[{ name: title, color: 'var(--series-1)', values: values.toReversed() }]}
      format={format}
      hovered={hovered}
      onHover={setHovered}
    />
  )
}

/** The newest earlier run like this one. A rerun of two tests says little about a full run. */
function findEarlier<T extends { id: string }>([newest, ...earlier]: T[], isAlike: (a: T, b: T) => boolean): string {
  return (earlier.find((run) => isAlike(run, newest)) ?? earlier[0]).id
}

interface TestHistoryProps {
  /** Null in the public sample report: runs cannot be opened or compared. */
  projectId: string | null
  runs: ReportTestRun[]
  frequentFailures: ReportHistory['frequentFailures']
}

export function TestHistory({ projectId, runs, frequentFailures }: TestHistoryProps) {
  if (runs.length === 0) return null
  return (
    <>
      <article className="card stack">
        <h2 className="card__title">Test run history</h2>
        <Trend
          title="Tests that passed"
          runs={runs}
          values={runs.map(({ summaryJson, totalTests }) => ((summaryJson?.passed ?? 0) / totalTests) * 100)}
          format={(percent) => `${formatNumber(percent)}%`}
        />
        <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="data-table">
            <thead><tr><th>Started</th><th>Result</th><th>Tests</th><th>Duration</th></tr></thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td><ReportLink projectId={projectId} path={`test-runs/${run.id}`}>{new Date(run.createdAt).toLocaleString()}</ReportLink></td>
                  <td><StatusBadge tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</StatusBadge></td>
                  <td>{countTests(run.totalTests)}<div className="table-subtext">{summarize(run)}</div></td>
                  <td>{run.startedAt && run.completedAt ? formatDuration(Date.parse(run.completedAt) - Date.parse(run.startedAt)) : 'Did not start'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {runs.length > 1 && <p className="field-hint">The newest {runs.length} runs. Runs can contain different tests{projectId === null ? '.' : ', so compare two of them to see what changed.'}</p>}
      </article>

      {frequentFailures.length > 0 && (
        <article className="card">
          <h2 className="card__title">Tests that failed most often</h2>
          <ul className="plain-list">
            {frequentFailures.map(({ testCaseId, title, runs: total, failed }) => (
              <li key={testCaseId}>
                <ReportLink projectId={projectId} path={`test-cases/${testCaseId}`}>{title}</ReportLink>
                <div className="table-subtext">Failed in {failed} of {total} runs</div>
              </li>
            ))}
          </ul>
        </article>
      )}

      {projectId !== null && runs.length > 1 && (
        <article className="card stack">
          <h2 className="card__title">What changed between two test runs</h2>
          <RunPicker
            runs={runs.map((run) => ({ id: run.id, name: nameTestRun(run) }))}
            initialFrom={findEarlier(runs, (a, b) => a.totalTests === b.totalTests)}
          >
            {(from, to) => <TestRunComparison projectId={projectId} from={from} to={to} />}
          </RunPicker>
        </article>
      )}
    </>
  )
}

export function PerformanceHistory({ projectId, runs }: { projectId: string | null; runs: ReportPerformanceRun[] }) {
  if (runs.length === 0) return null
  return (
    <>
      <article className="card stack">
        <h2 className="card__title">Performance history</h2>
        <Trend
          title="Response time (95% of requests were faster)"
          runs={runs}
          values={runs.map(({ totals }) => totals.p95Ms)}
          format={formatMs}
        />
        <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="data-table">
            <thead><tr><th>Started</th><th>Result</th><th>Load</th><th>95% within</th><th>Failed</th><th>Requests/s</th></tr></thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td><ReportLink projectId={projectId} path={`performance-runs/${run.id}`}>{new Date(run.createdAt).toLocaleString()}</ReportLink></td>
                  <td><StatusBadge tone={LOAD_STATUS[run.status].tone}>{LOAD_STATUS[run.status].label}</StatusBadge></td>
                  <td>{LOAD_TYPES[run.type].label}<div className="table-subtext">Up to {countUsers(run.virtualUsers)}</div></td>
                  <td>{formatMs(run.totals.p95Ms)}</td>
                  <td>{run.totals.errorPercent}%</td>
                  <td>{formatNumber(run.totals.requestsPerSecond)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {projectId !== null && runs.length > 1 && (
        <article className="card stack">
          <h2 className="card__title">What changed between two performance tests</h2>
          <RunPicker
            runs={runs.map((run) => ({ id: run.id, name: namePerformanceRun(run) }))}
            initialFrom={findEarlier(runs, (a, b) => a.type === b.type && a.virtualUsers === b.virtualUsers)}
          >
            {(from, to) => <PerformanceComparison projectId={projectId} from={from} to={to} />}
          </RunPicker>
        </article>
      )}
    </>
  )
}
