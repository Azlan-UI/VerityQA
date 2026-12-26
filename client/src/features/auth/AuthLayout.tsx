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
        <div className="auth-pitch">
          <p>Find the bugs before your users do.</p>
          <p className="auth-pitch__more">Connect your website or API. VerityQA explores it, drafts the tests, runs what you approve and shows you the proof.</p>
        </div>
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
