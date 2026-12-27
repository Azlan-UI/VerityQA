import { Link, useViewTransitionState } from 'react-router-dom'

/** The name of a project. On the way to its page it grows into the heading there. */
export function ProjectLink({ id, name }: { id: string; name: string }) {
  const to = `/projects/${id}`
  const opening = useViewTransitionState(to)
  return (
    <Link viewTransition className="table-link" to={to} state={{ name }} style={{ viewTransitionName: opening ? 'project-name' : undefined }}>
      {name}
    </Link>
  )
}
