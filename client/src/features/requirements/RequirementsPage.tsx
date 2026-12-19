import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, projectsApi, requirementsApi } from '../../lib/apiClient'
import type { Paginated, Requirement, RequirementStatus } from '../../types/api'
import { statusOf, TEST_TYPES } from './labels'
import { RequirementDialog } from './RequirementDialog'

const PAGE_SIZE = 20

export function RequirementsPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [projectName, setProjectName] = useState('')
  const [list, setList] = useState<Paginated<Requirement> | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState({ search: '', status: '' as RequirementStatus | '', page: 1 })
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), requirementsApi.list(projectId, { ...filters, limit: PAGE_SIZE })])
      .then(([project, requirements]) => {
        if (!current) return
        setProjectName(project.name)
        setList(requirements)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load requirements.')
      })
    return () => {
      current = false
    }
  }, [projectId, filters])

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setFilters((f) => ({ ...f, search: searchInput.trim(), page: 1 }))
  }

  const filtered = Boolean(filters.search || filters.status)
  const totalPages = list ? Math.max(1, Math.ceil(list.total / PAGE_SIZE)) : 1
  const setPage = (page: number) => setFilters((f) => ({ ...f, page }))

  return (
    <section>
      <PageHeader
        eyebrow={projectName || 'Project'}
        title="Requirements"
        description="Describe what you want tested. VerityQA compares it with what it found and checks that the scope is complete."
        actions={
          <div className="row-actions">
            <Link className="button button--secondary" to={`/projects/${projectId}`}>Back to project</Link>
            {projectName && <button className="button" onClick={() => setCreating(true)}>New requirement</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      {!list && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading requirements...</span></div>
      )}

      {list && list.total === 0 && !filtered && (
        <div className="card empty-state">
          <h2 className="card__title">No requirements yet</h2>
          <p className="muted">Start with one thing your application must do, such as adding products to a cart.</p>
          <button className="button" onClick={() => setCreating(true)}>New requirement</button>
          <p><button className="button button--secondary button--sm" onClick={() => setFilters((f) => ({ ...f, status: 'ARCHIVED' }))}>Show archived</button></p>
        </div>
      )}

      {list && (list.total > 0 || filtered) && (
        <div className="card table-card">
          <form className="toolbar" onSubmit={onSearch}>
            <label className="field toolbar__search">
              <span className="sr-only">Search requirements</span>
              <input className="input" placeholder="Search requirements" maxLength={200} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
            </label>
            <label className="field">
              <span className="sr-only">Status filter</span>
              <select className="input" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as RequirementStatus | '', page: 1 }))}>
                <option value="">Not archived</option>
                <option value="DRAFT">Not approved</option>
                <option value="APPROVED">Approved</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </label>
            <button type="submit" className="button button--secondary">Search</button>
          </form>
          {list.items.length === 0 ? (
            <p className="muted">No requirements match these filters.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Requirement</th><th>Modules</th><th>Test types</th><th>Status</th></tr></thead>
                <tbody>
                  {list.items.map((requirement) => {
                    const { label, tone } = statusOf(requirement)
                    const text = requirement.description
                    return (
                      <tr key={requirement.id}>
                        <td>
                          <Link className="table-link" to={`/projects/${projectId}/requirements/${requirement.id}`}>
                            {text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text}
                          </Link>
                        </td>
                        <td>{requirement.modules.join(', ') || '–'}</td>
                        <td>{requirement.testTypes.map((type) => TEST_TYPES[type]).join(', ')}</td>
                        <td><StatusBadge tone={tone}>{label}</StatusBadge></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="pagination">
            <span className="muted">Page {filters.page} of {totalPages} · {list.total} {filtered ? 'matching' : 'total'}</span>
            {totalPages > 1 && (
              <div className="row-actions">
                <button className="button button--secondary button--sm" disabled={filters.page <= 1} onClick={() => setPage(filters.page - 1)}>Previous</button>
                <button className="button button--secondary button--sm" disabled={filters.page >= totalPages} onClick={() => setPage(filters.page + 1)}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}

      {creating && (
        <RequirementDialog
          projectId={projectId}
          onClose={() => setCreating(false)}
          onDone={(saved) => navigate(`/projects/${projectId}/requirements/${saved.id}`)}
        />
      )}
    </section>
  )
}
