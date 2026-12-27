import { useCallback, useEffect, useRef } from 'react'
import { NavLink, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { PROJECT_SECTIONS } from '../../features/projects/sections'
import { CaseIcon } from '../visuals/CaseIcon'
import { useLoad } from '../../hooks/useLoad'
import { PROJECTS_CHANGED, projectsApi } from '../../lib/apiClient'
import { canAnimate } from '../../lib/motion'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'nav-link nav-link--sub nav-link--active' : 'nav-link nav-link--sub'

/** Chooses the project to work on and leads to each part of it. */
export function ProjectNav() {
  const navigate = useNavigate()
  const match = useMatch('/projects/:id/*')
  const projectId = match?.params.id ?? ''
  const load = useCallback(() => projectsApi.list({ page: 1, limit: 100 }), [])
  const { data, error, reload } = useLoad(load)

  useEffect(() => {
    window.addEventListener(PROJECTS_CHANGED, reload)
    return () => window.removeEventListener(PROJECTS_CHANGED, reload)
  }, [reload])

  // On small screens the parts are in one row, which may hide the open one.
  const parts = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    const row = parts.current
    const link = row?.querySelector<HTMLElement>('[aria-current]')
    if (!row || !link) return
    row.scrollTo({ left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2, behavior: canAnimate() ? 'smooth' : 'instant' })
  }, [pathname])

  function open(id: string) {
    // The same part of the other project. One test or run belongs to one project only, so its list opens.
    const section = match?.params['*']?.split('/')[0]
    void navigate(id ? `/projects/${id}${section ? `/${section}` : ''}` : '/projects', { viewTransition: true })
  }

  const projects = data?.items ?? []
  const listed = projects.some(({ id }) => id === projectId)

  return (
    <div className="project-nav">
      <label className="field">
        <span>Current project</span>
        <select className="input" value={projectId} disabled={!data} onChange={(e) => open(e.target.value)}>
          <option value="">{data ? 'Choose a project' : error ? 'Not available' : 'Loading…'}</option>
          {projectId && !listed && <option value={projectId}>This project</option>}
          {projects.map(({ id, name, status }) => (
            <option key={id} value={id}>{status === 'ARCHIVED' ? `${name} (archived)` : name}</option>
          ))}
        </select>
      </label>
      {error && <button type="button" className="button button--secondary button--sm" onClick={reload}>Load projects again</button>}
      {projectId && (
        <nav className="primary-nav" aria-label="Project" ref={parts}>
          <NavLink viewTransition to={`/projects/${projectId}`} end className={linkClass}><CaseIcon name="overview" />Overview</NavLink>
          {PROJECT_SECTIONS.map(({ path, label }) => (
            <NavLink viewTransition key={path} to={`/projects/${projectId}/${path}`} className={linkClass}><CaseIcon name={path} />{label}</NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}
