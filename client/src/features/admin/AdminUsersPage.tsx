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
import { adminApi, ApiError } from '../../lib/apiClient'
import type { Account, UserRole } from '../../types/api'
import { ListToolbar } from './ListToolbar'

const LIMIT = 20
const NO_FILTERS = { search: '', role: '', status: '', page: 1 }

/** Whose accounts are disabled at once. */
const GROUPS: { role: UserRole | 'ALL'; label: string }[] = [
  { role: 'DEVELOPER', label: 'all developers' },
  { role: 'ADMIN', label: 'all other administrators' },
  { role: 'ALL', label: 'everyone except you' },
]

export function AdminUsersPage() {
  const { user: me } = useAuth()
  const [filters, filter] = useFilters(NO_FILTERS)
  const { data, error, reload } = useList(useCallback(() => adminApi.users({ ...filters, limit: LIMIT }), [filters]))
  const [changing, setChanging] = useState<Account | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [group, setGroup] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function changeStatus(account: Account) {
    const { name, status } = await adminApi.setUserStatus(account.id, account.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')
    setNotice(status === 'ACTIVE' ? `${name} can sign in again.` : `The account of ${name} is disabled.`)
    setChanging(null)
    reload()
  }

  async function disableGroup(role: UserRole | 'ALL') {
    const { disabled } = await adminApi.disableUsers(role)
    setNotice(disabled === 0 ? 'No active account was left to disable.' : `${disabled} ${disabled === 1 ? 'account is' : 'accounts are'} disabled.`)
    setGroup(null)
    reload()
  }

  async function remove({ id, name }: Account) {
    await adminApi.deleteUser(id)
    setNotice(`The account of ${name} is deleted.`)
    setDeleting(null)
    // The last account of the last page may be gone.
    if (data?.items.length === 1 && filters.page > 1) filter({ page: filters.page - 1 })
    else reload()
  }

  function askToDelete(account: Account) {
    setConfirmation('')
    setDeleting(account)
  }

  return (
    <>
      <Toast text={notice} onClose={() => setNotice(null)} />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <div className="card table-card">
        <ListToolbar label="Search by name or email" search={filters.search} onSearch={(search) => filter({ search })}>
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
          <button className="button button--danger" onClick={() => setGroup(0)}>Disable many</button>
        </ListToolbar>
        {!data && !error && <Loading label="Loading users…" shape="table" />}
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
                        <td>{role === 'ADMIN' ? 'Admin' : 'Developer'}</td>
                        <td>{projectCount}</td>
                        <td>{new Date(createdAt).toLocaleDateString()}</td>
                        <td><StatusBadge tone={status === 'ACTIVE' ? 'success' : 'danger'}>{status === 'ACTIVE' ? 'Active' : 'Disabled'}</StatusBadge></td>
                        <td>
                          <div className="row-actions">
                            <Link viewTransition className="button button--secondary button--sm" to={`/admin/audit-log?actorId=${id}`}>Activity</Link>
                            {id === me?.id ? (
                              <span className="muted">You</span>
                            ) : (
                              <>
                                <button
                                  className={`button button--sm ${status === 'ACTIVE' ? 'button--danger' : 'button--secondary'}`}
                                  onClick={() => setChanging(account)}
                                >
                                  {status === 'ACTIVE' ? 'Disable' : 'Enable'}
                                </button>
                                {status === 'DISABLED' && (
                                  <button className="button button--danger button--sm" onClick={() => askToDelete(account)}>Delete</button>
                                )}
                              </>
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
      {group !== null && (
        <FormDialog
          title="Disable many accounts"
          submitLabel="Disable accounts"
          danger
          onSubmit={() => disableGroup(GROUPS[group].role)}
          onClose={() => setGroup(null)}
        >
          <label className="field">
            <span>Whose accounts</span>
            <select className="input" value={group} onChange={(e) => setGroup(Number(e.target.value))}>
              {GROUPS.map(({ label }, index) => <option key={label} value={index}>{label[0].toUpperCase() + label.slice(1)}</option>)}
            </select>
          </label>
          <p className="muted">
            They are signed out, and everything that runs for their projects is stopped. Nothing is deleted. You can only enable them again one by one.
          </p>
        </FormDialog>
      )}
      {deleting && (
        <FormDialog
          title={`Delete ${deleting.name} for good?`}
          submitLabel="Delete account"
          danger
          onSubmit={async () => {
            if (confirmation.trim().toLowerCase() !== deleting.email) throw new ApiError('Type the email address of the account exactly.')
            await remove(deleting)
          }}
          onClose={() => setDeleting(null)}
        >
          <p className="muted">
            This also deletes {deleting.projectCount === 1 ? '1 project' : `${deleting.projectCount} projects`} with all tests, results and evidence. It cannot be undone. The audit log keeps what this account did, without its name.
          </p>
          <label className="field">
            <span>Type {deleting.email} to confirm</span>
            <input className="input" autoComplete="off" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </label>
        </FormDialog>
      )}
    </>
  )
}
