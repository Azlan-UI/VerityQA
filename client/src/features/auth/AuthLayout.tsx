import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { BakerStreet } from '../../components/visuals/BakerStreet'
import { BrandMark } from '../../components/visuals/CaseIcon'
import { useMotion } from '../../hooks/useMotion'
import { usePageTitle } from '../../hooks/usePageTitle'
import './auth.css'
import { ProductPreview } from './ProductPreview'
import { ProductStory } from './ProductStory'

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
  const [motionOn, toggleMotion] = useMotion()
  // Whoever comes from the other form has seen the scene arrive already.
  const settled = (useLocation().state as { settled?: boolean } | null)?.settled
  usePageTitle(title)

  // Whoever scrolled down here still starts at the top of the next page.
  useEffect(() => () => window.scrollTo(0, 0), [])

  return (
    <main className={settled ? 'auth--settled' : undefined}>
      <BakerStreet entering={entering} />
      <div className={entering ? 'auth-shell auth-shell--enter' : 'auth-shell'}>
        <div className="auth-stage">
          <div className="brand"><BrandMark /><p className="brand-name">VerityQA</p></div>
          <div className="auth-pitch">
            <p>Find the bugs before your users do.</p>
            <p className="auth-pitch__more">Connect your website or API. VerityQA explores it, drafts the tests, runs what you approve and shows you the proof.</p>
            <a href="#how-it-works">See how it works</a>
          </div>
        </div>
        <div id="account" className="auth-card card">
          <h1 className="auth-card__title">{title}</h1>
          <p className="muted">{description}</p>
          {children}
          <p className="muted auth-footer">{footer}</p>
        </div>
        <ProductPreview />
      </div>
      <ProductStory />
      <button type="button" className="motion-switch" onClick={toggleMotion}>{motionOn ? 'Pause animations' : 'Play animations'}</button>
    </main>
  )
}
