import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Pagination } from '../../components/common/Pagination'
import { Loading } from '../../components/common/Loading'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Toast } from '../../components/common/Toast'
import { useAuth } from '../../context/AuthContext'
import { useFilters } from '../../hooks/useFilters'
import { useList } from '../../hooks/useLoad'
import { adminApi } from '../../lib/apiClient'
import type { AdminProject } from '../../types/api'
import { ListToolbar } from './ListToolbar'

const LIMIT = 20
const NO_FILTERS = { search: '', status: '', page: 1 }

/** Only the owner can open a project, so the others have no link. */
export function AdminProjectsPage() {
  const { user: me } = useAuth()
  const [filters, filter] = useFilters(NO_FILTERS)
  const { data, error, reload } = useList(useCallback(() => adminApi.projects({ ...filters, limit: LIMIT }), [filters]))
  const [changing, setChanging] = useState<AdminProject | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function changeStatus({ id, name, status }: AdminProject) {
    await adminApi.setProjectStatus(id, status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE')
    setNotice(`${name} is ${status === 'ACTIVE' ? 'archived' : 'active again'}.`)
    setChanging(null)
    reload()
  }

  return (
    <>
      <Toast text={notice} onClose={() => setNotice(null)} />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <p className="muted">You can see and archive every project, but only its owner can open it, change it or run tests.</p>
      <div className="card table-card">
        <ListToolbar label="Search by project or owner" search={filters.search} onSearch={(search) => filter({ search })}>
          <label className="field">
            <span className="sr-only">Status</span>
            <select className="input" value={filters.status} onChange={(e) => filter({ status: e.target.value })}>
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </label>
        </ListToolbar>
        {!data && !error && <Loading label="Loading projects…" shape="table" />}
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
                          {owner.id === me?.id ? <Link viewTransition className="table-link" to={`/projects/${id}`}>{name}</Link> : name}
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
