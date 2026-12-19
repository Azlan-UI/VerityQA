import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, apiImportsApi, connectionsApi, projectsApi } from '../../lib/apiClient'
import type { ApiEndpoint, ApiImportResult, Connection, HttpMethod, PaginatedApiEndpoints } from '../../types/api'
import { EndpointDialog } from './EndpointDialog'
import { ImportDialog } from './ImportDialog'

const PAGE_SIZE = 20
const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const SOURCE_LABELS = { POSTMAN: 'Postman', OPENAPI: 'OpenAPI', OBSERVED: 'Observed' }

export function ApiEndpointsPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [projectName, setProjectName] = useState('')
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [data, setData] = useState<PaginatedApiEndpoints | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState({ search: '', method: '' as HttpMethod | '', connectionId: '', page: 1 })
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ApiImportResult | null>(null)
  const [importing, setImporting] = useState(false)
  const [viewing, setViewing] = useState<ApiEndpoint | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), connectionsApi.list(projectId, { page: 1, limit: 100 })])
      .then(([project, list]) => {
        if (!current) return
        setProjectName(project.name)
        setConnections(list.items)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load the project.')
      })
    return () => {
      current = false
    }
  }, [projectId])

  useEffect(() => {
    let current = true
    apiImportsApi
      .list(projectId, { ...filters, limit: PAGE_SIZE })
      .then((endpoints) => {
        if (!current) return
        setData(endpoints)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load endpoints.')
      })
    return () => {
      current = false
    }
  }, [projectId, filters, version])

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setFilters((f) => ({ ...f, search: searchInput.trim(), page: 1 }))
  }

  const active = connections?.filter((connection) => connection.status === 'ACTIVE') ?? []
  const nameOf = (id: string) => connections?.find((connection) => connection.id === id)?.name ?? 'Unknown'
  const filtered = Boolean(filters.search || filters.method || filters.connectionId)
  const loaded = data !== null && connections !== null
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const setPage = (page: number) => setFilters((f) => ({ ...f, page }))

  return (
    <section>
      <PageHeader
        eyebrow={projectName || 'Project'}
        title="API endpoints"
        description="API operations imported from files or observed during website discovery."
        actions={
          <div className="row-actions">
            <Link className="button button--secondary" to={`/projects/${projectId}`}>Back to project</Link>
            {active.length > 0 && <button className="button" onClick={() => setImporting(true)}>Import file</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {result && (
        <div className="alert alert--success" role="status">
          Imported "{result.title}": {result.created} added, {result.updated} updated
          {result.skippedCount > 0 && (
            <details>
              <summary>{result.skippedCount} skipped</summary>
              <ul className="plain-list">
                {result.skipped.map((item, index) => (
                  <li key={index}><strong>{item.name}</strong>: {item.reason}</li>
                ))}
              </ul>
              {result.skippedCount > result.skipped.length && <p>Showing the first {result.skipped.length}.</p>}
            </details>
          )}
        </div>
      )}

      {!loaded && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading endpoints...</span></div>
      )}

      {loaded && data.total === 0 && !filtered && (
        <div className="card empty-state">
          <h2 className="card__title">No endpoints yet</h2>
          {active.length > 0 ? (
            <>
              <p className="muted">Import a Postman collection or OpenAPI file to list your API's endpoints.</p>
              <button className="button" onClick={() => setImporting(true)}>Import file</button>
            </>
          ) : (
            <>
              <p className="muted">Endpoints belong to a connection, so add an active one first.</p>
              <Link className="button" to={`/projects/${projectId}/connections`}>Go to connections</Link>
            </>
          )}
        </div>
      )}

      {loaded && (data.total > 0 || filtered) && (
        <>
          <div className="card toolbar-card">
            <form className="toolbar" onSubmit={onSearch}>
              <label className="field toolbar__search">
                <span className="sr-only">Search endpoints</span>
                <input className="input" placeholder="Search by path or description" maxLength={200} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
              </label>
              <label className="field">
                <span className="sr-only">Method filter</span>
                <select className="input" value={filters.method} onChange={(e) => setFilters((f) => ({ ...f, method: e.target.value as HttpMethod | '', page: 1 }))}>
                  <option value="">All methods</option>
                  {METHODS.map((method) => <option key={method}>{method}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="sr-only">Connection filter</span>
                <select className="input" value={filters.connectionId} onChange={(e) => setFilters((f) => ({ ...f, connectionId: e.target.value, page: 1 }))}>
                  <option value="">All connections</option>
                  {connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.name}</option>)}
                </select>
              </label>
              <button type="submit" className="button button--secondary">Search</button>
            </form>
          </div>

          <div className="card table-card">
            {data.total === 0 ? (
              <p className="muted">No endpoints match these filters.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Endpoint</th><th>Authentication</th><th>Connection</th><th>Source</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {data.items.map((endpoint) => (
                      <tr key={endpoint.id}>
                        <td>
                          <strong className="endpoint-path">{endpoint.method} {endpoint.path}</strong>
                          {endpoint.summary && <div className="table-subtext">{endpoint.summary}</div>}
                        </td>
                        <td>{endpoint.authType ?? 'None'}</td>
                        <td>{nameOf(endpoint.connectionId)}</td>
                        <td>
                          <div className="row-actions">
                            {SOURCE_LABELS[endpoint.source]}
                            {endpoint.hasScripts && <StatusBadge tone="warning">Has scripts</StatusBadge>}
                          </div>
                        </td>
                        <td>
                          <button className="button button--secondary button--sm" aria-label={`View ${endpoint.method} ${endpoint.path}`} onClick={() => setViewing(endpoint)}>View</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {totalPages > 1 && (
              <div className="pagination">
                <span className="muted">Page {filters.page} of {totalPages} · {data.total} total</span>
                <div className="row-actions">
                  <button className="button button--secondary button--sm" disabled={filters.page <= 1} onClick={() => setPage(filters.page - 1)}>Previous</button>
                  <button className="button button--secondary button--sm" disabled={filters.page >= totalPages} onClick={() => setPage(filters.page + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {importing && (
        <ImportDialog
          projectId={projectId}
          connections={active}
          onClose={() => setImporting(false)}
          onDone={(imported) => {
            setImporting(false)
            setResult(imported)
            setVersion((v) => v + 1)
          }}
        />
      )}
      {viewing && (
        <EndpointDialog endpoint={viewing} connectionName={nameOf(viewing.connectionId)} onClose={() => setViewing(null)} />
      )}
    </section>
  )
}
