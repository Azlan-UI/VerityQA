import type { KeyboardEvent, PointerEvent } from 'react'

interface Series {
  name: string
  color: string
  /** One value for each position; null leaves a gap. */
  values: (number | null)[]
}

interface LineChartProps {
  title: string
  /** Where the values are on the axis, which goes from 0 to `end`. */
  positions: number[]
  end: number
  axisEnds: [string, string]
  /** Said after the values, such as "at 5 s". */
  describePosition: (index: number) => string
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

export function LineChart({ title, positions, end, axisEnds, describePosition, series, format, limit, hovered, onHover }: LineChartProps) {
  const all = series.flatMap(({ values }) => values).filter((value) => value !== null)
  const top = niceMax(Math.max(limit?.value ?? 0, ...all))
  const x = (index: number) => (positions[index] / end) * 100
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
    const position = ((clientX - left) / width) * end
    let nearest = 0
    positions.forEach((item, index) => {
      if (Math.abs(item - position) < Math.abs(positions[nearest] - position)) nearest = index
    })
    onHover(nearest)
  }

  function onKeyDown(e: KeyboardEvent) {
    const change = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!change) return
    e.preventDefault()
    onHover(Math.min(positions.length - 1, Math.max(0, (hovered ?? 0) + change)))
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
          {hovered !== null && <span>{describePosition(hovered)}</span>}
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
      <div className="chart__seconds" aria-hidden="true"><span>{axisEnds[0]}</span><span>{axisEnds[1]}</span></div>
    </figure>
  )
}
