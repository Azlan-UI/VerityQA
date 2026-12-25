import { Outlet, useParams } from 'react-router-dom'

/** Starts each page afresh for another project, so that nothing of the previous one stays on screen. */
export function ProjectPages() {
  const { id } = useParams<{ id: string }>()
  return <Outlet key={id} />
}
