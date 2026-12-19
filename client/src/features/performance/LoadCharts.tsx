import { useState } from 'react'
import { LineChart } from '../../components/charts/LineChart'
import type { PerformanceResults } from '../../types/api'
import { formatMs, formatNumber } from './labels'

interface LoadChartsProps {
  timeline: PerformanceResults['timeline']
  p95Ms: number
  /** Keeps the axis steady while the run is active. */
  plannedSeconds: number | null
}

export function LoadCharts({ timeline, p95Ms, plannedSeconds }: LoadChartsProps) {
  const [hoveredIndex, setHovered] = useState<number | null>(null)
  if (timeline.length === 0) return null
  const hovered = hoveredIndex === null ? null : Math.min(hoveredIndex, timeline.length - 1)
  const interval = timeline.length > 1 ? timeline[1].second - timeline[0].second : 1
  const seconds = timeline.map(({ second }) => second)
  const lastSecond = Math.max(1, seconds[seconds.length - 1], plannedSeconds ?? 0)
  const shared = {
    positions: seconds,
    end: lastSecond,
    axisEnds: ['0 s', `${lastSecond} s`] as [string, string],
    describePosition: (index: number) => `at ${seconds[index]} s`,
    hovered,
    onHover: setHovered,
  }
  const perSecond = (count: number) => count / interval

  return (
    <div className="stack">
      <LineChart
        {...shared}
        title="Response time (95% of requests were faster)"
        series={[{ name: 'Response time', color: 'var(--series-1)', values: timeline.map((point) => point.p95Ms) }]}
        format={formatMs}
        limit={{ name: 'Pass mark', value: p95Ms }}
      />
      <LineChart
        {...shared}
        title="Active users"
        series={[{ name: 'Users', color: 'var(--series-1)', values: timeline.map(({ users }) => users) }]}
        format={formatNumber}
      />
      <LineChart
        {...shared}
        title="Requests per second"
        series={[
          { name: 'all requests', color: 'var(--series-1)', values: timeline.map(({ requests }) => perSecond(requests)) },
          { name: 'failed', color: 'var(--series-2)', values: timeline.map(({ failed }) => perSecond(failed)) },
        ]}
        format={formatNumber}
      />
      <details>
        <summary>Show these values as a table</summary>
        <div className="table-wrap chart-table">
          <table className="data-table">
            <thead><tr><th>Second</th><th>Users</th><th>Requests</th><th>Failed</th><th>95% faster than</th></tr></thead>
            <tbody>
              {timeline.map((point) => (
                <tr key={point.second}>
                  <td>{point.second}</td>
                  <td>{point.users}</td>
                  <td>{point.requests}</td>
                  <td>{point.failed}</td>
                  <td>{formatMs(point.p95Ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
