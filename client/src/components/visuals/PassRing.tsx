import type { CSSProperties } from 'react'
import type { TestCounts } from '../../types/api'

const RADIUS = 26

interface PassRingProps {
  tests: Pick<TestCounts, 'approved' | 'passed' | 'failed'>
  large?: boolean
}

/** The share of approved tests that passed and failed. The text next to it says the same. */
export function PassRing({ tests: { approved, passed, failed }, large }: PassRingProps) {
  if (approved === 0) return null
  const share = (count: number) => (count / approved) * 100
  // Rounded down, so that 100% always means every test.
  const percent = Math.floor(share(passed))
  return (
    <div className={large ? 'pass-ring pass-ring--large' : 'pass-ring'} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <circle className="pass-ring__track" cx="32" cy="32" r={RADIUS} pathLength="100" />
        {failed > 0 && <Arc tone="failed" length={share(failed)} offset={share(passed)} />}
        {passed > 0 && <Arc tone="passed" length={share(passed)} offset={0} />}
      </svg>
      <span className="pass-ring__value">{percent}%</span>
    </div>
  )
}

function Arc({ tone, length, offset }: { tone: 'passed' | 'failed'; length: number; offset: number }) {
  const style: CSSProperties = { strokeDasharray: `${length} 100`, strokeDashoffset: -offset }
  return <circle className={`pass-ring__arc pass-ring__arc--${tone}`} cx="32" cy="32" r={RADIUS} pathLength="100" style={style} />
}
