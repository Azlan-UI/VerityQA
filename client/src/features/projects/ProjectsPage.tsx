import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { SearchField } from '../../components/common/SearchField'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../context/AuthContext'
import { ApiError, projectsApi } from '../../lib/apiClient'
import type { Project, ProjectStatus } from '../../types/api'
import { canDelete } from './canDelete'
import { DeleteProjectDialog } from './DeleteProjectDialog'

interface ProjectFormState {
  name: string
  description: string
  status: ProjectStatus
}

const emptyForm: ProjectFormState = { name: '', description: '', status: 'ACTIVE' }

export function ProjectsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState<Project[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [limit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ProjectStatus | ''>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [form, setForm] = useState<ProjectFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)

  const latest = useRef(0)

  const totalPages = Math.max(1, Math.ceil(total / limit))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const request = ++latest.current
    try {
      const res = await projectsApi.list({ search, status, page, limit })
      // An answer to an earlier search may arrive last.
      if (request !== latest.current) return
      setItems(res.items)
      setTotal(res.total)
    } catch (err) {
      if (request !== latest.current) return
      setError(err instanceof ApiError ? err.message : 'Failed to load projects.')
    }
    setLoading(false)
  }, [search, status, page, limit])

  useEffect(() => {
    void load()
  }, [load])

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setDialogOpen(true)
  }

  function openEdit(p: Project) {
    setEditing(p)
    setForm({ name: p.name, description: p.description ?? '', status: p.status })
    setDialogOpen(true)
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        status: form.status,
      }
      if (editing) {
        await projectsApi.update(editing.id, payload)
        setNotice('Project updated.')
      } else {
        const { id } = await projectsApi.create(payload)
        void navigate(`/projects/${id}`)
        return
      }
      setDialogOpen(false)
      setEditing(null)
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save project.')
    } finally {
      setSaving(false)
    }
  }

  /** Shows the project as archived at once, and takes it back if the server refuses. */
  async function onArchive(p: Project) {
    const show = (project: Project) => setItems((all) => all.map((item) => (item.id === p.id ? project : item)))
    setError(null)
    setNotice(null)
    setConfirmArchive(null)
    show({ ...p, status: 'ARCHIVED' })
    try {
      const res = await projectsApi.remove(p.id)
      setNotice(res.message || 'Project archived.')
    } catch (err) {
      show(p)
      setError(err instanceof ApiError ? err.message : 'Failed to archive project.')
      return
    }
    await load()
  }

  function onDeleted(name: string) {
    setNotice(`${name} is deleted.`)
    setError(null)
    setDeleting(null)
    // The last project of the last page may be gone.
    if (items.length === 1 && page > 1) setPage(page - 1)
    else void load()
  }

  const empty = !loading && !error && items.length === 0

  const pagination = useMemo(() => {
    return { canPrev: page > 1, canNext: page < totalPages }
  }, [page, totalPages])

  return (
    <section>
      <PageHeader
        eyebrow="Projects"
        title="Projects"
        description="Each project tests one product. Only you can open yours."
        actions={<button className="button" onClick={openCreate}>New project</button>}
      />

      {notice && <div className="alert alert--success" role="status">{notice}</div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <div className="card toolbar-card">
        <div className="toolbar">
          <SearchField label="Search by name or description" onSearch={(text) => { setPage(1); setSearch(text) }} />
          <label className="field">
            <span className="sr-only">Status filter</span>
            <select className="input" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value as ProjectStatus | '') }}>
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </label>
        </div>
      </div>

      <div className="card table-card">
        {loading && items.length === 0 ? (
          <Loading label="Loading projects..." shape="table" />
        ) : error && items.length === 0 ? (
          <div className="empty-state">
            <h2 className="card__title">Your projects could not be loaded</h2>
            <p className="muted">They are still saved. Try again when the server is running.</p>
            <button className="button" onClick={() => void load()}>Try again</button>
          </div>
        ) : empty ? (
          <div className="empty-state">
            <h2 className="card__title">No projects found</h2>
            <p className="muted">Create a project to start organizing testing work, or adjust your filters.</p>
            <button className="button" onClick={openCreate}>Create project</button>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th className="table-actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link className="table-link" to={`/projects/${p.id}`}>{p.name}</Link>
                        {p.description && <div className="table-subtext">{p.description}</div>}
                        {p.archivedByAdmin && <div className="table-subtext">Archived by an administrator</div>}
                      </td>
                      <td><StatusBadge tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}>{p.status}</StatusBadge></td>
                      <td>{new Date(p.updatedAt).toLocaleString()}</td>
                      <td>
                        <div className="row-actions">
                          <Link className="button button--sm" aria-label={`Open ${p.name}`} to={`/projects/${p.id}`}>Open</Link>
                          <button className="button button--secondary button--sm" onClick={() => openEdit(p)}>Edit</button>
                          {p.status === 'ACTIVE' && <button className="button button--danger button--sm" onClick={() => setConfirmArchive(p)}>Archive</button>}
                          {canDelete(p, user) && <button className="button button--danger button--sm" onClick={() => setDeleting(p)}>Delete</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span className="muted">Page {page} of {totalPages} · {total} total</span>
              <div className="row-actions">
                <button className="button button--secondary button--sm" disabled={!pagination.canPrev} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <button className="button button--secondary button--sm" disabled={!pagination.canNext} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          </>
        )}
      </div>

      {dialogOpen && (
        <div className="dialog-backdrop" role="dialog" aria-modal="true">
          <div className="dialog card">
            <h2 className="card__title">{editing ? 'Edit project' : 'Create project'}</h2>
            <form className="form-grid" onSubmit={onSave}>
              <label className="field"><span>Name</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={160} />
                <span className="field-hint">The website or app you are testing, such as "University website". Use one project for each.</span>
              </label>
              <label className="field"><span>Description</span><textarea className="input" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={2000} />
                <span className="field-hint">Optional. What the site does and what you want to test on it.</span>
              </label>
              <label className="field"><span>Status</span>
                <select className="input" value={form.status} disabled={!!editing?.archivedByAdmin && user?.role !== 'ADMIN'} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                <span className="field-hint">Active: you can work on it. Archived: kept for its history, but no longer in use.</span>
              </label>
              <div className="dialog-actions">
                <button type="button" className="button button--secondary" onClick={() => setDialogOpen(false)}>Cancel</button>
                <button type="submit" className="button" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleting && <DeleteProjectDialog project={deleting} onDeleted={() => onDeleted(deleting.name)} onClose={() => setDeleting(null)} />}

      {confirmArchive && (
        <div className="dialog-backdrop" role="dialog" aria-modal="true">
          <div className="dialog card">
            <h2 className="card__title">Archive project</h2>
            <p className="muted">Archive "{confirmArchive.name}"? Everything that runs for it is stopped. You can restore it, or delete it for good, afterwards.</p>
            <div className="dialog-actions">
              <button type="button" className="button button--secondary" onClick={() => setConfirmArchive(null)}>Cancel</button>
              <button type="button" className="button button--danger" onClick={() => void onArchive(confirmArchive)}>Archive</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
