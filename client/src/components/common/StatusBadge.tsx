import type { ReactNode } from 'react'

type StatusTone = 'neutral' | 'success' | 'warning' | 'danger'

interface StatusBadgeProps {
  tone?: StatusTone
  /** Something is happening right now. */
  live?: boolean
  children: ReactNode
}

export function StatusBadge({
  tone = 'neutral',
  live,
  children,
}: StatusBadgeProps) {
  // Another status is a new stamp, which falls on the file again (motion.css).
  return <span key={`${tone} ${String(children)}`} className={`status-badge status-badge--${tone}${live ? ' status-badge--live' : ''}`}>{children}</span>
}
