import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useFilters } from '../../hooks/useFilters'
import { ApiError, performanceApi, projectsApi } from '../../lib/apiClient'
import type { Paginated, PerformanceRun } from '../../types/api'
import { countUsers, formatRate, isActive, LOAD_TYPES, RUN_STATUS } from './labels'
import { StartPerformanceDialog } from './StartPerformanceDialog'

const PAGE_SIZE = 20
const POLL_MS = 3000
const NO_FILTERS = { status: '', page: 1 }

export function PerformanceRunsPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [projectName, setProjectName] = useState('')
  const [runs, setRuns] = useState<Paginated<PerformanceRun> | null>(null)
  const [{ status, page }, filter] = useFilters(NO_FILTERS)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), performanceApi.list(projectId, { status, page, limit: PAGE_SIZE })])
      .then(([project, list]) => {
        if (!current) return
        setProjectName(project.name)
        setRuns(list)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load performance tests.')
      })
    return () => {
      current = false
    }
  }, [projectId, status, page, version])

  const active = runs?.items.some(isActive) ?? false
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [active])

  const totalPages = runs ? Math.max(1, Math.ceil(runs.total / PAGE_SIZE)) : 1

  return (
    <section>
      <PageHeader
        icon="performance-runs"
        eyebrow={projectName || 'Project'}
        title="Performance"
        description="See how your API behaves when many users call it at once, and at which load it becomes too slow."
        actions={
          <div className="row-actions">
            {runs && <button className="button" onClick={() => setStarting(true)}>New performance test</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!runs && !error && (
        <Loading label="Loading performance tests…" shape="table" />
      )}

      {runs && runs.total === 0 && !status && (
        <div className="card empty-state">
          <h2 className="card__title">No performance tests yet</h2>
          <p className="muted">
            You need imported API endpoints and an environment whose ownership is verified under <Link viewTransition to={`/projects/${projectId}/connections`}>Connections</Link>.
          </p>
        </div>
      )}

      {runs && (runs.total > 0 || status) && (
        <div className="card table-card">
          <div className="toolbar">
            <label className="field">
              <span className="sr-only">Status</span>
              <select
                className="input"
                value={status}
                onChange={(e) => filter({ status: e.target.value })}
              >
                <option value="">Any status</option>
                {Object.entries(RUN_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          {runs.items.length === 0 ? (
            <p className="muted">No performance tests have this status.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Started</th><th>Environment</th><th>Test</th><th>Best load within the pass mark</th><th>Status</th></tr></thead>
                <tbody>
                  {runs.items.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <Link viewTransition className="table-link" to={`/projects/${projectId}/performance-runs/${run.id}`}>
                          {new Date(run.createdAt).toLocaleString()}
                        </Link>
                      </td>
                      <td>
                        {run.configJson.environmentName}
                        <div className="table-subtext endpoint-path">{run.baseUrl}</div>
                      </td>
                      <td>
                        {LOAD_TYPES[run.type].label}
                        <div className="table-subtext">Up to {countUsers(run.configJson.virtualUsers)}, {run.configJson.durationSeconds} s</div>
                      </td>
                      <td>
                        {run.bestStep ? countUsers(run.bestStep.users) : 'None'}
                        {run.bestStep && <div className="table-subtext">{formatRate(run.bestStep.requestsPerSecond)}</div>}
                      </td>
                      <td><StatusBadge tone={RUN_STATUS[run.status].tone} live={run.status === 'RUNNING'}>{RUN_STATUS[run.status].label}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pagination">
            <span className="muted">Page {page} of {totalPages} · {runs.total} {status ? 'matching' : 'total'}</span>
            {totalPages > 1 && (
              <div className="row-actions">
                <button className="button button--secondary button--sm" disabled={page <= 1} onClick={() => filter({ page: page - 1 })}>Previous</button>
                <button className="button button--secondary button--sm" disabled={page >= totalPages} onClick={() => filter({ page: page + 1 })}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}

      {starting && <StartPerformanceDialog projectId={projectId} onClose={() => setStarting(false)} />}
    </section>
  )
}
