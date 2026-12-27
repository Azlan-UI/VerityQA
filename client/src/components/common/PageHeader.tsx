import type { ReactNode } from 'react'
import { usePageTitle } from '../../hooks/usePageTitle'
import { CaseIcon } from '../visuals/CaseIcon'

interface PageHeaderProps {
  /** The object of this part of a project, engraved on a brass medallion. */
  icon?: string
  eyebrow: string
  title: string
  description: string
  actions?: ReactNode
  /** Lets the title grow out of an element of the previous page that has the same name. */
  transitionName?: string
}

export function PageHeader({
  icon,
  eyebrow,
  title,
  description,
  actions,
  transitionName,
}: PageHeaderProps) {
  usePageTitle(title, eyebrow)
  return (
    <div className="page-header">
      {icon && <span className="page-header__emblem" aria-hidden="true"><CaseIcon name={icon} /></span>}
      <div className="page-header__text">
        <p className="page-header__eyebrow">{eyebrow}</p>
        <h1 className="page-header__title" style={{ viewTransitionName: transitionName }}>{title}</h1>
        <p className="page-header__description">{description}</p>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </div>
  )
}
