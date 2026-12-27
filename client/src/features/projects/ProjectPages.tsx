import { useEffect } from 'react'
import { Link, Outlet, useMatch, useParams } from 'react-router-dom'
import { CaseIcon } from '../../components/visuals/CaseIcon'
import { CaseThread } from './CaseThread'
import { rememberProject } from './lastProject'
import { PROJECT_SECTIONS } from './sections'

/** Starts each page afresh for another project, so that nothing of the previous one stays on screen. */
export function ProjectPages() {
  const { id = '' } = useParams<{ id: string }>()
  // The overview has the whole trail already.
  const inside = useMatch('/projects/:id/:section/*')
  useEffect(() => rememberProject(id), [id])
  return (
    <>
      {inside && <CaseThread key={`thread-${id}`} projectId={id} />}
      <Outlet key={id} />
      <Neighbours />
    </>
  )
}

/** Leads from the end of one part of the project to the next. */
function Neighbours() {
  const match = useMatch('/projects/:id/:section')
  const index = PROJECT_SECTIONS.findIndex(({ path }) => path === match?.params.section)
  if (!match || index < 0) return null
  const base = `/projects/${match.params.id}`
  const previous = PROJECT_SECTIONS[index - 1] ?? { path: '', label: 'Overview' }
  const next = PROJECT_SECTIONS.at(index + 1)
  return (
    <nav className="neighbours no-print" aria-label="Previous and next step">
      <Link viewTransition className="neighbours__link" to={previous.path ? `${base}/${previous.path}` : base}>
        <CaseIcon name={previous.path || 'overview'} />
        <span><span className="neighbours__way">Back</span>{previous.label}</span>
      </Link>
      {next && (
        <Link viewTransition className="neighbours__link neighbours__link--next" to={`${base}/${next.path}`}>
          <span><span className="neighbours__way">Next</span>{next.label}</span>
          <CaseIcon name={next.path} />
        </Link>
      )}
    </nav>
  )
}
