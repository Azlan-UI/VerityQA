import type { ReactNode } from 'react'
import { BakerStreet } from '../../components/visuals/BakerStreet'
import { BrandMark } from '../../components/visuals/CaseIcon'

/** How long the door of 221B takes to open, in milliseconds (motion.css). */
export const WALK_IN = 760

interface AuthLayoutProps {
  title: string
  description: string
  footer: ReactNode
  children: ReactNode
  /** The visitor is signed in and walks through the door. */
  entering?: boolean
}

export function AuthLayout({ title, description, footer, children, entering }: AuthLayoutProps) {
  return (
    <main className={entering ? 'auth-shell auth-shell--enter' : 'auth-shell'}>
      <BakerStreet entering={entering} />
      <div className="auth-stage">
        <div className="brand"><BrandMark /><p className="brand-name">VerityQA</p></div>
        <blockquote className="auth-quote">
          <p>It is a capital mistake to theorise before one has data.</p>
          <footer>Sherlock Holmes, A Scandal in Bohemia</footer>
        </blockquote>
      </div>
      <div className="auth-card card">
        <h1 className="auth-card__title">{title}</h1>
        <p className="muted">{description}</p>
        {children}
        <p className="muted auth-footer">{footer}</p>
      </div>
    </main>
  )
}
