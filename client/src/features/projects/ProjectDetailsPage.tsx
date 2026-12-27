import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useViewTransitionState } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Toast } from '../../components/common/Toast'
import { useAuth } from '../../context/AuthContext'
import { ApiError, projectsApi } from '../../lib/apiClient'
import type { Project, ProjectStatus } from '../../types/api'
import { House } from '../../components/visuals/House'
import { canDelete } from './canDelete'
import { CaseTrail } from './CaseTrail'
import { DeleteProjectDialog } from './DeleteProjectDialog'
import { PROJECT_SECTIONS } from './sections'

export function ProjectDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname, state } = useLocation()
  const arriving = useViewTransitionState(pathname)
  // The link that led here knew the name already.
  const knownName = (state as { name?: string } | null)?.name
  const [project, setProject] = useState<Project | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', status: 'ACTIVE' as ProjectStatus })

  useEffect(() => {
    if (!id) return
    let mounted = true
    setLoading(true)
    setError(null)
    projectsApi
      .get(id)
      .then((p) => {
        if (!mounted) return
        setProject(p)
        setForm({ name: p.name, description: p.description ?? '', status: p.status })
      })
      .catch((err) => {
        if (!mounted) return
        setError(err instanceof ApiError ? err.message : 'Failed to load project.')
      })
      .finally(() => mounted && setLoading(false))
    return () => {
      mounted = false
    }
  }, [id])

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    setError(null)
    try {
      const updated = await projectsApi.update(id, {
        name: form.name.trim(),
        description: form.description.trim(),
        status: form.status,
      })
      setProject(updated)
      setEditing(false)
      setNotice('Project updated.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project.')
    } finally {
      setSaving(false)
    }
  }

  async function onArchive() {
    if (!id || !project) return
    const res = await projectsApi.remove(id)
    setArchiving(false)
    setNotice(res.message)
    try {
      const refreshed = await projectsApi.get(id)
      setProject(refreshed)
      setForm((current) => ({ ...current, status: refreshed.status }))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load project.')
    }
  }

  const locked = !!project?.archivedByAdmin && user?.role !== 'ADMIN'

  return (
    <section>
      <PageHeader
        icon="overview"
        eyebrow="Project"
        title={project?.name ?? knownName ?? 'Project'}
        transitionName={arriving ? 'project-name' : undefined}
        description="Follow the thread to the next step, or open any window or door below."
        actions={
          <div className="row-actions">
            {project && <button className="button button--secondary" onClick={() => setEditing(true)}>Edit</button>}
          </div>
        }
      />
      <Toast text={notice} onClose={() => setNotice(null)} />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {locked && <div className="alert" role="status">This project was archived by an administrator. Only an administrator can restore it.</div>}
      {loading ? (
        <Loading label="Loading project…" />
      ) : !project ? (
        <div className="card"><p className="muted">Project not found.</p></div>
      ) : (
        <div className="stack">
          {!editing && (
            <>
              {project.status === 'ACTIVE' && <CaseTrail projectId={project.id} />}
              <House rooms={PROJECT_SECTIONS} base={`/projects/${project.id}`} />
            </>
          )}
          <div className="detail-grid">
            <article className="card">
              <div className="card-heading">
                <h2 className="card__title">Details</h2>
                <StatusBadge tone={project.status === 'ACTIVE' ? 'success' : 'neutral'}>{project.status}</StatusBadge>
              </div>
              <dl className="detail-list">
                <div><dt>Name</dt><dd>{project.name}</dd></div>
                <div><dt>Description</dt><dd>{project.description || <span className="muted">No description</span>}</dd></div>
                <div><dt>Project ID</dt><dd><code>{project.id}</code></dd></div>
                <div><dt>Created</dt><dd>{new Date(project.createdAt).toLocaleString()}</dd></div>
                <div><dt>Updated</dt><dd>{new Date(project.updatedAt).toLocaleString()}</dd></div>
              </dl>
              <div className="row-actions" style={{ marginTop: 16 }}>
                {project.status === 'ACTIVE' && <button className="button button--danger" onClick={() => setArchiving(true)}>Archive project</button>}
                {canDelete(project, user) && <button className="button button--danger" onClick={() => setDeleting(true)}>Delete project</button>}
              </div>
            </article>

            {editing && (
              <article className="card">
                <h2 className="card__title">Edit project</h2>
                <form className="form-grid" onSubmit={onSave}>
                  <label className="field"><span>Name</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={160} />
                    <span className="field-hint">The website or app you are testing, such as "University website". Use one project for each.</span>
                  </label>
                  <label className="field"><span>Description</span><textarea className="input" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={2000} />
                    <span className="field-hint">Optional. What the site does and what you want to test on it.</span>
                  </label>
                  <label className="field"><span>Status</span>
                    <select className="input" value={form.status} disabled={locked} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                    <span className="field-hint">Active: you can work on it. Archived: kept for its history, but no longer in use.</span>
                  </label>
                  <div className="dialog-actions">
                    <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>Cancel</button>
                    <button type="submit" className="button" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
                  </div>
                </form>
              </article>
            )}
          </div>
        </div>
      )}
      {archiving && project && (
        <FormDialog title={`Archive ${project.name}?`} submitLabel="Archive project" savingLabel="Archiving…" danger onSubmit={onArchive} onClose={() => setArchiving(false)}>
          <p className="muted">Everything that runs for it is stopped. You can restore it, or delete it for good, afterwards.</p>
        </FormDialog>
      )}
      {deleting && project && (
        <DeleteProjectDialog project={project} onDeleted={() => void navigate('/projects', { replace: true, viewTransition: true })} onClose={() => setDeleting(false)} />
      )}
    </section>
  )
}
