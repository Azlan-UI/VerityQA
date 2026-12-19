import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Pagination } from '../../components/common/Pagination'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLoad } from '../../hooks/useLoad'
import { adminApi, projectsApi } from '../../lib/apiClient'
import type { AdminProject } from '../../types/api'
import { ListToolbar } from './ListToolbar'

const LIMIT = 20

export function AdminProjectsPage() {
  const [filters, setFilters] = useState({ search: '', status: '', page: 1 })
  const { data, error, reload } = useLoad(useCallback(() => adminApi.projects({ ...filters, limit: LIMIT }), [filters]))
  const [changing, setChanging] = useState<AdminProject | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filter = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change })

  async function changeStatus({ id, name, status }: AdminProject) {
    if (status === 'ACTIVE') await projectsApi.remove(id)
    else await projectsApi.update(id, { status: 'ACTIVE' })
    setNotice(`${name} is ${status === 'ACTIVE' ? 'archived' : 'active again'}.`)
    setChanging(null)
    reload()
  }

  return (
    <>
      {notice && <div className="alert alert--success" role="status">{notice}</div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <div className="card table-card">
        <ListToolbar label="Search by project or owner" onSearch={(search) => filter({ search })}>
          <label className="field">
            <span className="sr-only">Status</span>
            <select className="input" value={filters.status} onChange={(e) => filter({ status: e.target.value })}>
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </label>
        </ListToolbar>
        {!data && !error && <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading projects...</span></div>}
        {data?.total === 0 && <p className="muted">No projects match.</p>}
        {data && data.total > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Project</th><th>Owner</th><th>Created</th><th>Status</th><th className="table-actions-col">Actions</th></tr></thead>
                <tbody>
                  {data.items.map((project) => {
                    const { id, name, description, owner, createdAt, status, archivedByAdmin } = project
                    return (
                      <tr key={id}>
                        <td>
                          <Link className="table-link" to={`/projects/${id}`}>{name}</Link>
                          {description && <div className="table-subtext">{description}</div>}
                        </td>
                        <td>
                          {owner.name}{owner.status === 'DISABLED' && ' (disabled)'}
                          <div className="table-subtext">{owner.email}</div>
                        </td>
                        <td>{new Date(createdAt).toLocaleDateString()}</td>
                        <td>
                          <StatusBadge tone={status === 'ACTIVE' ? 'success' : 'neutral'}>{status === 'ACTIVE' ? 'Active' : 'Archived'}</StatusBadge>
                          {status === 'ARCHIVED' && <div className="table-subtext">by {archivedByAdmin ? 'an administrator' : 'the owner'}</div>}
                        </td>
                        <td>
                          <button
                            className={`button button--sm ${status === 'ACTIVE' ? 'button--danger' : 'button--secondary'}`}
                            onClick={() => setChanging(project)}
                          >
                            {status === 'ACTIVE' ? 'Archive' : 'Restore'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={filters.page} limit={LIMIT} total={data.total} onChange={(page) => filter({ page })} />
          </>
        )}
      </div>
      {changing && (
        <FormDialog
          title={`${changing.status === 'ACTIVE' ? 'Archive' : 'Restore'} ${changing.name}?`}
          submitLabel={changing.status === 'ACTIVE' ? 'Archive project' : 'Restore project'}
          danger={changing.status === 'ACTIVE'}
          onSubmit={() => changeStatus(changing)}
          onClose={() => setChanging(null)}
        >
          <p className="muted">
            {changing.status === 'ACTIVE'
              ? 'Everything that runs for this project is stopped, and nothing new can be started. If it belongs to someone else, they cannot restore it. All data is kept.'
              : 'New runs can be started again.'}
          </p>
        </FormDialog>
      )}
    </>
  )
}
