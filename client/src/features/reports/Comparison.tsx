import { useCallback, useState, type ReactNode } from 'react'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLoad } from '../../hooks/useLoad'
import { reportsApi } from '../../lib/apiClient'
import type { ComparedTest, TestResultStatus } from '../../types/api'
import { formatMs } from '../performance/labels'
import { countTests, formatDuration, RESULT_STATUS } from '../test-runs/labels'
import { CHANGES } from './labels'

interface RunPickerProps {
  /** At least two, the newest first. */
  runs: { id: string; name: string }[]
  /** The run to compare the newest one with at first. */
  initialFrom: string
  children: (from: string, to: string) => ReactNode
}

export function RunPicker({ runs, initialFrom, children }: RunPickerProps) {
  const [from, setFrom] = useState(initialFrom)
  const [to, setTo] = useState(runs[0].id)
  const options = runs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)
  return (
    <>
      <div className="form-row">
        <label className="field"><span>First run</span><select className="input" value={from} onChange={(e) => setFrom(e.target.value)}>{options}</select>
          <span className="field-hint">The older run, to compare with.</span>
        </label>
        <label className="field"><span>Second run</span><select className="input" value={to} onChange={(e) => setTo(e.target.value)}>{options}</select>
          <span className="field-hint">The newer run, to see what changed.</span>
        </label>
      </div>
      {from === to ? <p className="muted">Choose two different runs.</p> : children(from, to)}
    </>
  )
}

interface ComparisonProps {
  projectId: string
  from: string
  to: string
}

const Waiting = ({ error }: { error: string | null }) =>
  error ? <div className="alert alert--danger" role="alert">{error}</div> : <p className="muted" role="status">Comparing...</p>

export function TestRunComparison({ projectId, from, to }: ComparisonProps) {
  const load = useCallback(() => reportsApi.compareTestRuns(projectId, from, to), [projectId, from, to])
  const { data, error } = useLoad(load)
  if (!data) return <Waiting error={error} />
  const changed = data.tests.filter(({ change }) => change !== 'SAME')
  const same = data.tests.filter(({ change }) => change === 'SAME')
  return (
    <>
      {changed.length > 0 ? <ComparedTests tests={changed} /> : <p className="prose">Every test has the same result in both runs.</p>}
      {same.length > 0 && (
        <details>
          <summary>{countTests(same.length)} with the same result</summary>
          <ComparedTests tests={same} />
        </details>
      )}
    </>
  )
}

const describeResult = (status: TestResultStatus | null, durationMs: number | null) =>
  status === null ? 'Not in this run' : `${RESULT_STATUS[status].label}${durationMs === null ? '' : `, ${formatDuration(durationMs)}`}`

const ComparedTests = ({ tests }: { tests: ComparedTest[] }) => (
  <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
    <table className="data-table">
      <thead><tr><th>Test</th><th>First run</th><th>Second run</th><th>Change</th></tr></thead>
      <tbody>
        {tests.map((test, index) => (
          <tr key={index}>
            <td>
              {test.title}
              <div className="table-subtext">{test.module}{test.edited && '. The test itself was edited between the runs.'}</div>
            </td>
            <td>{describeResult(test.from, test.fromDurationMs)}</td>
            <td>{describeResult(test.to, test.toDurationMs)}</td>
            <td><StatusBadge tone={CHANGES[test.change].tone}>{CHANGES[test.change].label}</StatusBadge></td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

function describeDifference(from: number | null | undefined, to: number | null | undefined): string {
  if (typeof from !== 'number' || typeof to !== 'number') return 'Cannot be compared'
  const difference = Math.round(to) - Math.round(from)
  if (difference === 0) return 'The same'
  return `${formatMs(Math.abs(difference))} ${difference > 0 ? 'slower' : 'faster'}`
}

export function PerformanceComparison({ projectId, from, to }: ComparisonProps) {
  const load = useCallback(() => reportsApi.comparePerformanceRuns(projectId, from, to), [projectId, from, to])
  const { data, error } = useLoad(load)
  if (!data) return <Waiting error={error} />
  const rows = [
    { name: 'All requests', from: data.from.totals, to: data.to.totals },
    ...data.endpoints.map(({ method, path, ...sides }) => ({ name: `${method} ${path}`, ...sides })),
  ]
  return (
    <>
      {!data.sameLoad && (
        <p className="prose">These tests used different loads or requests, so a difference does not show that the application changed.</p>
      )}
      <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
        <table className="data-table">
          <thead><tr><th>Requests</th><th>First: 95% within</th><th>Second: 95% within</th><th>Difference</th><th>Failed</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td className="endpoint-path">{row.name}</td>
                <td>{row.from ? formatMs(row.from.p95Ms) : 'Not in this test'}</td>
                <td>{row.to ? formatMs(row.to.p95Ms) : 'Not in this test'}</td>
                <td>{describeDifference(row.from?.p95Ms, row.to?.p95Ms)}</td>
                <td>{row.from ? `${row.from.errorPercent}%` : 'None'} then {row.to ? `${row.to.errorPercent}%` : 'none'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
