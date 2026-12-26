import type { ReactNode } from 'react'
import { BakerStreet } from '../../components/visuals/BakerStreet'
import { BrandMark } from '../../components/visuals/CaseIcon'

interface AuthLayoutProps {
  title: string
  description: string
  footer: ReactNode
  children: ReactNode
}

export function AuthLayout({ title, description, footer, children }: AuthLayoutProps) {
  return (
    <main className="auth-shell">
      <BakerStreet />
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
