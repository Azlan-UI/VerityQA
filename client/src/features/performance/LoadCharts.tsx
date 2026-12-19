import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { PerformanceResults } from '../../types/api'
import { formatMs, formatNumber } from './labels'

interface Series {
  name: string
  color: string
  /** One value for each second on the axis; null leaves a gap. */
  values: (number | null)[]
}

interface ChartProps {
  title: string
  seconds: number[]
  lastSecond: number
  series: Series[]
  format: (value: number) => string
  limit?: { name: string; value: number }
  hovered: number | null
  onHover: (index: number | null) => void
}

/** The next of 1, 2, 5, 10, 20, ... so the axis has clean numbers. */
function niceMax(value: number): number {
  if (value <= 1) return 1
  const unit = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 5, 10].map((factor) => factor * unit).find((top) => top >= value) ?? value
}

function LineChart({ title, seconds, lastSecond, series, format, limit, hovered, onHover }: ChartProps) {
  const all = series.flatMap(({ values }) => values).filter((value) => value !== null)
  const top = niceMax(Math.max(limit?.value ?? 0, ...all))
  const x = (index: number) => (seconds[index] / lastSecond) * 100
  const y = (value: number) => 100 - (value / top) * 100

  function toPath(values: (number | null)[]): string {
    let drawing = false
    return values
      .map((value, index) => {
        if (value === null) {
          drawing = false
          return ''
        }
        const point = `${x(index)} ${y(value)}`
        const part = drawing ? `L${point}` : `M${point}h0`
        drawing = true
        return part
      })
      .join('')
  }

  function onPointerMove({ clientX, currentTarget }: PointerEvent<HTMLDivElement>) {
    const { left, width } = currentTarget.getBoundingClientRect()
    const second = ((clientX - left) / width) * lastSecond
    let nearest = 0
    seconds.forEach((item, index) => {
      if (Math.abs(item - second) < Math.abs(seconds[nearest] - second)) nearest = index
    })
    onHover(nearest)
  }

  function onKeyDown(e: KeyboardEvent) {
    const change = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!change) return
    e.preventDefault()
    onHover(Math.min(seconds.length - 1, Math.max(0, (hovered ?? 0) + change)))
  }

  return (
    <figure className="chart">
      <figcaption className="chart__head">
        <span className="list-title">{title}</span>
        <span className="chart__readout">
          {series.map(({ name, color, values }) => {
            const value = hovered === null ? null : values[hovered]
            if (series.length === 1 && hovered === null) return null
            return (
              <span key={name}>
                <span className="chart__key" style={{ background: color }} aria-hidden="true" />
                {hovered !== null && <strong>{value === null ? 'No answer' : format(value)}</strong>}
                {series.length > 1 && ` ${name}`}
              </span>
            )
          })}
          {hovered !== null && <span>at {seconds[hovered]} s</span>}
        </span>
      </figcaption>
      <div className="chart__body">
        <div className="chart__axis" aria-hidden="true"><span>{format(top)}</span><span>{format(top / 2)}</span><span>{format(0)}</span></div>
        <div
          className="chart__plot"
          tabIndex={0}
          role="group"
          aria-label={`${title} over time. Use the left and right arrow keys to read the values.`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => onHover(null)}
          onFocus={() => onHover(hovered ?? 0)}
          onBlur={() => onHover(null)}
          onKeyDown={onKeyDown}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 50, 100].map((line) => <path key={line} className="chart__grid" d={`M0 ${line}H100`} />)}
            {limit && <path className="chart__limit" d={`M0 ${y(limit.value)}H100`} />}
            {series.map(({ name, color, values }) => <path key={name} className="chart__line" stroke={color} d={toPath(values)} />)}
            {hovered !== null && <path className="chart__cursor" d={`M${x(hovered)} 0V100`} />}
          </svg>
          {limit && (
            <span className={`chart__limit-label${y(limit.value) < 25 ? ' chart__limit-label--below' : ''}`} style={{ top: `${y(limit.value)}%` }}>
              {limit.name}: {format(limit.value)}
            </span>
          )}
          {hovered !== null &&
            series.map(({ name, color, values }) => {
              const value = values[hovered]
              return value === null ? null : (
                <span key={name} className="chart__dot" style={{ left: `${x(hovered)}%`, top: `${y(value)}%`, background: color }} />
              )
            })}
        </div>
      </div>
      <div className="chart__seconds" aria-hidden="true"><span>0 s</span><span>{lastSecond} s</span></div>
    </figure>
  )
}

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
  const shared = {
    seconds,
    lastSecond: Math.max(1, seconds[seconds.length - 1], plannedSeconds ?? 0),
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
