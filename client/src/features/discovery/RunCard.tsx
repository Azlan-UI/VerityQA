import { useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, discoveryApi } from '../../lib/apiClient'
import type { DiscoveryRun } from '../../types/api'
import { isActive } from './status'

const STATUS = {
  QUEUED: { label: 'Waiting', tone: 'neutral' },
  RUNNING: { label: 'Running', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
} as const

const STOPPED_BY = {
  PAGES: 'It reached the page limit, so some pages were not opened.',
  TIME: 'It reached the 10-minute limit, so some pages were not opened.',
  DATA: 'It reached the download limit, so some pages were not opened.',
}

function Names({ title, hint, items }: { title: string; hint: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <details>
      <summary>{title} ({items.length})</summary>
      <p className="muted">{hint}</p>
      <ul className="plain-list">{items.map((item) => <li key={item} className="endpoint-path">{item}</li>)}</ul>
    </details>
  )
}

interface RunCardProps {
  run: DiscoveryRun
  onCancelled: () => void
}

export function RunCard({ run, onCancelled }: RunCardProps) {
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { summaryJson: summary } = run

  async function cancel() {
    setCancelling(true)
    setError(null)
    try {
      await discoveryApi.cancel(run.projectId, run.id)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel the run.')
    } finally {
      setCancelling(false)
      onCancelled()
    }
  }

  return (
    <article className="card stack">
      <div className="card-heading">
        <h2 className="card__title endpoint-path">{run.baseUrl}</h2>
        <div className="row-actions">
          <StatusBadge tone={STATUS[run.status].tone} live={run.status === 'RUNNING'}>{STATUS[run.status].label}</StatusBadge>
          {isActive(run) && (
            <button className="button button--secondary button--sm" onClick={() => void cancel()} disabled={cancelling}>
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </button>
          )}
        </div>
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {run.errorSummary && <div className="alert alert--danger">{run.errorSummary}</div>}
      {run.status === 'QUEUED' && <p className="muted">Waiting for the worker to start this run.</p>}
      {run.status === 'RUNNING' && <p className="muted">Opening pages. New ones appear below as they are found.</p>}
      {summary && (
        <>
          <p>
            {summary.endpointsSeen === 0
              ? 'The pages made no API calls that VerityQA could record.'
              : `API calls found: ${summary.endpointsSeen} (${summary.endpointsAdded} new).`}{' '}
            <Link viewTransition to={`/projects/${run.projectId}/api-endpoints`}>View API endpoints</Link>
          </p>
          {summary.stoppedBy && <p className="muted">{STOPPED_BY[summary.stoppedBy]}</p>}
          <Names
            title="Blocked hosts"
            hint="Pages tried to contact these hosts. If pages look incomplete, add the host to the connection's allowed hosts."
            items={summary.blockedHosts}
          />
          <Names
            title="Skipped links"
            hint="These look like actions, such as signing out or deleting, so they weren't opened."
            items={summary.skippedLinks}
          />
        </>
      )}
    </article>
  )
}
