import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../context/AuthContext'
import { ApiError, projectsApi } from '../../lib/apiClient'
import type { Project, ProjectStatus } from '../../types/api'

export function ProjectDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [project, setProject] = useState<Project | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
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
    if (!confirm(`Archive "${project.name}"?`)) return
    try {
      const res = await projectsApi.remove(id)
      setNotice(res.message)
      const refreshed = await projectsApi.get(id)
      setProject(refreshed)
      setForm((current) => ({ ...current, status: refreshed.status }))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to archive project.')
    }
  }

  const locked = !!project?.archivedByAdmin && user?.role !== 'ADMIN'

  if (loading) return <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading project...</span></div>

  return (
    <section>
      <PageHeader
        eyebrow="Project"
        title={project?.name ?? 'Project'}
        description="Project details and settings. All changes are authorized by the backend."
        actions={
          <div className="row-actions">
            <Link className="button button--secondary" to="/projects">Back to projects</Link>
            {project && <button className="button button--secondary" onClick={() => setEditing(true)}>Edit</button>}
            {project && <Link className="button" to={`/projects/${project.id}/connections`}>Connections</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/api-endpoints`}>API endpoints</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/discovery`}>Discovery</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/requirements`}>Requirements</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/test-cases`}>Test cases</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/test-runs`}>Test runs</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/performance-runs`}>Performance</Link>}
            {project && <Link className="button" to={`/projects/${project.id}/report`}>Report</Link>}
          </div>
        }
      />
      {notice && <div className="alert alert--success" role="status">{notice}</div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {locked && <div className="alert" role="status">This project was archived by an administrator. Only an administrator can restore it.</div>}
      {!project ? (
        <div className="card"><p className="muted">Project not found.</p></div>
      ) : (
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
              <button className="button button--danger" onClick={() => void onArchive()} disabled={project.status === 'ARCHIVED'}>Archive project</button>
            </div>
          </article>

          {editing && (
            <article className="card">
              <h2 className="card__title">Edit project</h2>
              <form className="form-grid" onSubmit={onSave}>
                <label className="field"><span>Name</span><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} maxLength={160} /></label>
                <label className="field"><span>Description</span><textarea className="input" rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={2000} /></label>
                <label className="field"><span>Status</span>
                  <select className="input" value={form.status} disabled={locked} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </label>
                <div className="dialog-actions">
                  <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>Cancel</button>
                  <button type="submit" className="button" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
                </div>
              </form>
            </article>
          )}
        </div>
      )}
    </section>
  )
}
