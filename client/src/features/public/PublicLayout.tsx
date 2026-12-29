import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from '../../components/visuals/CaseIcon'
import { useAuth } from '../../context/AuthContext'
import './public.css'

const SOURCE = 'https://github.com/Azlan-UI/VerityQA'

/** The frame of the pages that anybody can read without an account. */
export function PublicLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  return (
    <div className="public">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="public-header">
        <Link viewTransition className="brand" to="/"><BrandMark /><span className="brand-name">VerityQA</span></Link>
        <nav className="row-actions" aria-label="Account">
          {isAuthenticated ? (
            <Link viewTransition className="button" to="/">Open my dashboard</Link>
          ) : (
            <>
              <Link viewTransition className="button button--secondary" to="/login">Sign in</Link>
              <Link viewTransition className="button" to="/register">Create account</Link>
            </>
          )}
        </nav>
      </header>
      <main id="main-content">{children}</main>
      <footer className="public-footer">
        <span>VerityQA. Ship with proof, not hope.</span>
        <nav aria-label="More">
          <Link viewTransition to="/sample-report">Sample report</Link>
          <a href={SOURCE}>Source code on GitHub</a>
        </nav>
      </footer>
    </div>
  )
}
