import type { DiscoveredPageStatus, DiscoveryRun } from '../../types/api'

export const PAGE_STATUS = {
  ACCESSIBLE: { label: 'Opened', tone: 'success' },
  PROTECTED: { label: 'Needs sign-in', tone: 'warning' },
  REDIRECTED: { label: 'Redirected', tone: 'neutral' },
  INACCESSIBLE: { label: 'Failed', tone: 'danger' },
} as const satisfies Record<DiscoveredPageStatus, { label: string; tone: string }>

export const isActive = (run: DiscoveryRun) => run.status === 'QUEUED' || run.status === 'RUNNING'
