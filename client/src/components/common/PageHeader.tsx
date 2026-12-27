import type { ReactNode } from 'react'

interface PageHeaderProps {
  eyebrow: string
  title: string
  description: string
  actions?: ReactNode
  /** Lets the title grow out of an element of the previous page that has the same name. */
  transitionName?: string
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  transitionName,
}: PageHeaderProps) {
  return (
    <div className="page-header">
      <div>
        <p className="page-header__eyebrow">{eyebrow}</p>
        <h1 className="page-header__title" style={{ viewTransitionName: transitionName }}>{title}</h1>
        <p className="page-header__description">{description}</p>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </div>
  )
}
