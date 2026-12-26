interface LoadingProps {
  /** Read out by screen readers, such as "Loading projects...". */
  label: string
  /** The shape of what is coming, so that nothing jumps when it arrives. */
  shape?: 'table' | 'text' | 'cards'
}

const WIDTHS = ['62%', '78%', '54%', '70%', '58%']

/** Grey bars in the shape of the content that is being loaded. */
export function Loading({ label, shape = 'text' }: LoadingProps) {
  return (
    <div className={`skeleton skeleton--${shape}`} role="status">
      <span className="sr-only">{label}</span>
      {shape === 'cards'
        ? [0, 1, 2].map((key) => (
            <div className="card" key={key} aria-hidden="true">
              <span className="skeleton__bar skeleton__bar--title" />
              <span className="skeleton__bar" />
              <span className="skeleton__bar" style={{ width: '70%' }} />
            </div>
          ))
        : WIDTHS.map((width) => (
            <div className="skeleton__row" key={width} aria-hidden="true">
              <span className="skeleton__bar" style={{ width }} />
              {shape === 'table' && <span className="skeleton__bar" />}
              {shape === 'table' && <span className="skeleton__bar" />}
            </div>
          ))}
    </div>
  )
}
