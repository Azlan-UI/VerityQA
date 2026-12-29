import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface ReportLinkProps {
  /** Null in the public sample report, where there is nothing to open. */
  projectId: string | null
  path: string
  children: ReactNode
}

/** Leads from a report to a page of its project. */
export function ReportLink({ projectId, path, children }: ReportLinkProps) {
  if (projectId === null) return <strong>{children}</strong>
  return <Link viewTransition className="table-link" to={`/projects/${projectId}/${path}`}>{children}</Link>
}
