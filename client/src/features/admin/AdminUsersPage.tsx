import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Pagination } from '../../components/common/Pagination'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../context/AuthContext'
import { useLoad } from '../../hooks/useLoad'
import { adminApi } from '../../lib/apiClient'
import type { Account } from '../../types/api'
import { ListToolbar } from './ListToolbar'

const LIMIT = 20

export function AdminUsersPage() {
  const { user: me } = useAuth()
  const [filters, setFilters] = useState({ search: '', role: '', status: '', page: 1 })
  const { data, error, reload } = useLoad(useCallback(() => adminApi.users({ ...filters, limit: LIMIT }), [filters]))
  const [changing, setChanging] = useState<Account | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const filter = (change: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...change })

  async function changeStatus(account: Account) {
    const { name, status } = await adminApi.setUserStatus(account.id, account.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')
    setNotice(status === 'ACTIVE' ? `${name} can sign in again.` : `The account of ${name} is disabled.`)
    setChanging(null)
    reload()
  }

  return (
    <>
      {notice && <div className="alert alert--success" role="status">{notice}</div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <div className="card table-card">
        <ListToolbar label="Search by name or email" onSearch={(search) => filter({ search })}>
          <label className="field">
            <span className="sr-only">Role</span>
            <select className="input" value={filters.role} onChange={(e) => filter({ role: e.target.value })}>
              <option value="">Any role</option>
              <option value="DEVELOPER">Developers</option>
              <option value="ADMIN">Administrators</option>
            </select>
          </label>
          <label className="field">
            <span className="sr-only">Status</span>
            <select className="input" value={filters.status} onChange={(e) => filter({ status: e.target.value })}>
              <option value="">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="DISABLED">Disabled</option>
            </select>
          </label>
        </ListToolbar>
        {!data && !error && <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading users...</span></div>}
        {data?.total === 0 && <p className="muted">No users match.</p>}
        {data && data.total > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>User</th><th>Role</th><th>Projects</th><th>Joined</th><th>Status</th><th className="table-actions-col">Actions</th></tr></thead>
                <tbody>
                  {data.items.map((account) => {
                    const { id, name, email, role, projectCount, createdAt, status } = account
                    return (
                      <tr key={id}>
                        <td>{name}<div className="table-subtext">{email}</div></td>
                        <td>{role === 'ADMIN' ? 'Administrator' : 'Developer'}</td>
                        <td>{projectCount}</td>
                        <td>{new Date(createdAt).toLocaleDateString()}</td>
                        <td><StatusBadge tone={status === 'ACTIVE' ? 'success' : 'danger'}>{status === 'ACTIVE' ? 'Active' : 'Disabled'}</StatusBadge></td>
                        <td>
                          <div className="row-actions">
                            <Link className="button button--secondary button--sm" to={`/admin/audit-log?actorId=${id}`}>Activity</Link>
                            {id === me?.id ? (
                              <span className="muted">You</span>
                            ) : (
                              <button
                                className={`button button--sm ${status === 'ACTIVE' ? 'button--danger' : 'button--secondary'}`}
                                onClick={() => setChanging(account)}
                              >
                                {status === 'ACTIVE' ? 'Disable' : 'Enable'}
                              </button>
                            )}
                          </div>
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
          title={`${changing.status === 'ACTIVE' ? 'Disable' : 'Enable'} ${changing.name}?`}
          submitLabel={changing.status === 'ACTIVE' ? 'Disable account' : 'Enable account'}
          danger={changing.status === 'ACTIVE'}
          onSubmit={() => changeStatus(changing)}
          onClose={() => setChanging(null)}
        >
          <p className="muted">
            {changing.status === 'ACTIVE'
              ? 'They are signed out and cannot sign in again. Everything that runs for their projects is stopped. Their projects and results are kept.'
              : 'They can sign in again and use their projects. Runs that were stopped do not start again.'}
          </p>
        </FormDialog>
      )}
    </>
  )
}
