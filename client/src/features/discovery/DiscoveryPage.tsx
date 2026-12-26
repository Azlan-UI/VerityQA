import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, connectionsApi, discoveryApi, projectsApi } from '../../lib/apiClient'
import type { DiscoveredPage, DiscoveredPageStatus, DiscoveryRun, Paginated } from '../../types/api'
import { PageDialog } from './PageDialog'
import { RunCard } from './RunCard'
import { StartDiscoveryDialog, type DiscoveryTarget } from './StartDiscoveryDialog'
import { isActive, PAGE_STATUS } from './status'

const PAGE_SIZE = 20
const POLL_MS = 2000
const SETTLE_MS = 30_000
const NO_FILTERS = { search: '', status: '' as DiscoveredPageStatus | '', page: 1 }

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

export function DiscoveryPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [projectName, setProjectName] = useState('')
  const [targets, setTargets] = useState<DiscoveryTarget[] | null>(null)
  const [runs, setRuns] = useState<DiscoveryRun[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pages, setPages] = useState<(Paginated<DiscoveredPage> & { runId: string }) | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [viewing, setViewing] = useState<DiscoveredPage | null>(null)

  const run = runs?.find(({ id }) => id === selectedId) ?? runs?.[0]
  const runId = run?.id
  const active = run ? isActive(run) : false
  // A cancelled run gets its summary a moment later, when the worker stops.
  const settling = run?.status === 'CANCELLED' && run.startedAt !== null && run.summaryJson === null

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), connectionsApi.list(projectId, { page: 1, limit: 100 })])
      .then(([project, connections]) => {
        if (!current) return
        setProjectName(project.name)
        setTargets(
          connections.items
            .filter((connection) => connection.status === 'ACTIVE' && connection.kind !== 'API')
            .flatMap((connection) =>
              connection.environments
                .filter((environment) => environment.status === 'ENABLED')
                .map((environment) => ({ connection, environment })),
            ),
        )
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the project.'))
      })
    return () => {
      current = false
    }
  }, [projectId])

  useEffect(() => {
    let current = true
    discoveryApi
      .listRuns(projectId)
      .then((list) => {
        if (!current) return
        setRuns(list.items)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load discovery runs.'))
      })
    return () => {
      current = false
    }
  }, [projectId, version])

  useEffect(() => {
    if (!runId) return
    let current = true
    discoveryApi
      .listPages(projectId, { ...filters, runId, limit: PAGE_SIZE })
      .then((list) => {
        if (current) setPages({ ...list, runId })
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load pages.'))
      })
    return () => {
      current = false
    }
    // Reloads when the run's state changes, so the last pages are not missed.
  }, [projectId, runId, filters, version, run?.status])

  useEffect(() => {
    if (!active && !settling) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    // The worker may be gone, so do not wait for the summary forever.
    const stop = settling ? setTimeout(() => clearInterval(timer), SETTLE_MS) : undefined
    return () => {
      clearInterval(timer)
      clearTimeout(stop)
    }
  }, [active, settling])

  function select(id: string | null) {
    setSelectedId(id)
    setFilters(NO_FILTERS)
    setSearchInput('')
  }

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setFilters((f) => ({ ...f, search: searchInput.trim(), page: 1 }))
  }

  const loaded = runs !== null && targets !== null
  const canStart = targets !== null && targets.length > 0
  const shown = pages?.runId === runId ? pages : null
  const filtered = Boolean(filters.search || filters.status)
  const totalPages = shown ? Math.max(1, Math.ceil(shown.total / PAGE_SIZE)) : 1
  const setPage = (page: number) => setFilters((f) => ({ ...f, page }))

  return (
    <section>
      <PageHeader
        eyebrow={projectName || 'Project'}
        title="Discovery"
        description="Finds a website's pages, forms and API calls without changing anything on it."
        actions={
          <div className="row-actions">
            {canStart && <button className="button" onClick={() => setStarting(true)}>Start discovery</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      {!loaded && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading discovery...</span></div>
      )}

      {loaded && !run && (
        <div className="card empty-state">
          <h2 className="card__title">Nothing discovered yet</h2>
          {canStart ? (
            <>
              <p className="muted">Start discovery to list the pages, forms and API calls of your website.</p>
              <button className="button" onClick={() => setStarting(true)}>Start discovery</button>
            </>
          ) : (
            <>
              <p className="muted">Discovery needs an active website connection with an enabled environment.</p>
              <Link className="button" to={`/projects/${projectId}/connections`}>Go to connections</Link>
            </>
          )}
        </div>
      )}

      {loaded && run && (
        <div className="stack">
          {runs.length > 1 && (
            <label className="field"><span>Run</span>
              <select className="input" value={run.id} onChange={(e) => select(e.target.value)}>
                {runs.map((item) => (
                  <option key={item.id} value={item.id}>
                    {new Date(item.createdAt).toLocaleString()} · {item.baseUrl}
                  </option>
                ))}
              </select>
              <span className="field-hint">Each run keeps its own results. Choose an earlier one to see what was found then.</span>
            </label>
          )}
          <RunCard key={run.id} run={run} onCancelled={() => setVersion((v) => v + 1)} />

          {shown && (shown.total > 0 || filtered) && (
            <div className="card table-card">
              <form className="toolbar" onSubmit={onSearch}>
                <label className="field toolbar__search">
                  <span className="sr-only">Search pages</span>
                  <input className="input" placeholder="Search by path or title" maxLength={200} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
                </label>
                <label className="field">
                  <span className="sr-only">Result filter</span>
                  <select className="input" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as DiscoveredPageStatus | '', page: 1 }))}>
                    <option value="">All results</option>
                    {Object.entries(PAGE_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <button type="submit" className="button button--secondary">Search</button>
              </form>
              {shown.total === 0 ? (
                <p className="muted">No pages match these filters.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>Page</th><th>Result</th><th>Likely type</th><th>Likely module</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                      {shown.items.map((page) => (
                        <tr key={page.id}>
                          <td>
                            <strong>{page.title ?? page.path}</strong>
                            {page.title && <div className="table-subtext endpoint-path">{page.path}</div>}
                          </td>
                          <td>
                            <StatusBadge tone={PAGE_STATUS[page.status].tone}>{PAGE_STATUS[page.status].label}</StatusBadge>
                            {page.detail && <div className="table-subtext">{page.detail}</div>}
                          </td>
                          <td>{page.pageType ?? '–'}</td>
                          <td>{page.moduleCandidate ?? '–'}</td>
                          <td>
                            <button className="button button--secondary button--sm" aria-label={`View ${page.path}`} onClick={() => setViewing(page)}>View</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="pagination">
                <span className="muted">Page {filters.page} of {totalPages} · {shown.total} {filtered ? 'matching' : 'found'}</span>
                {totalPages > 1 && (
                  <div className="row-actions">
                    <button className="button button--secondary button--sm" disabled={filters.page <= 1} onClick={() => setPage(filters.page - 1)}>Previous</button>
                    <button className="button button--secondary button--sm" disabled={filters.page >= totalPages} onClick={() => setPage(filters.page + 1)}>Next</button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {starting && targets && (
        <StartDiscoveryDialog
          projectId={projectId}
          targets={targets}
          onClose={() => setStarting(false)}
          onDone={(started) => {
            setStarting(false)
            setRuns((list) => [started, ...(list ?? [])])
            select(started.id)
            setVersion((v) => v + 1)
          }}
        />
      )}
      {viewing && <PageDialog page={viewing} onClose={() => setViewing(null)} />}
    </section>
  )
}
