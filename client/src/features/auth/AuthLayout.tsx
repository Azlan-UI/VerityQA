import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BakerStreet } from '../../components/visuals/BakerStreet'
import { BrandMark } from '../../components/visuals/CaseIcon'
import { usePageTitle } from '../../hooks/usePageTitle'
import { ProductPreview } from '../public/ProductPreview'
import './auth.css'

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
  // Whoever comes from the other form has seen the scene arrive already.
  const settled = (useLocation().state as { settled?: boolean } | null)?.settled
  usePageTitle(title)

  return (
    <main className={settled ? 'auth--settled' : undefined}>
      <BakerStreet entering={entering} />
      <div className={entering ? 'auth-shell auth-shell--enter' : 'auth-shell'}>
        <div className="auth-stage">
          <Link viewTransition className="brand" to="/"><BrandMark /><span className="brand-name">VerityQA</span></Link>
          <div className="auth-pitch">
            <p>Find the bugs before your users do.</p>
            <p className="auth-pitch__more">Connect your website or API. VerityQA explores it, drafts the tests, runs what you approve and shows you the proof.</p>
            <Link viewTransition to="/sample-report">See a sample report</Link>
          </div>
        </div>
        <div className="auth-card card">
          <h1 className="auth-card__title">{title}</h1>
          <p className="muted">{description}</p>
          {children}
          <p className="muted auth-footer">{footer}</p>
        </div>
        <ProductPreview />
      </div>
    </main>
  )
}
