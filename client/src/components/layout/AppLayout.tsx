import { useLayoutEffect, useRef } from 'react'
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { BrandMark } from '../visuals/CaseIcon'
import { punchlineFor } from './punchlines'
import { ProjectNav } from './ProjectNav'
import { directionOf } from './travel'
import { UserMenu } from './UserMenu'

export function AppLayout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const last = useRef(pathname)

  // Before the new page is painted, so that both pages move the same way.
  useLayoutEffect(() => {
    if (last.current === pathname) return
    document.documentElement.dataset.travel = directionOf(last.current, pathname)
    last.current = pathname
  }, [pathname])

  const navItems = [
    { to: '/', label: 'Dashboard', end: true },
    { to: '/projects', label: 'Projects', end: false },
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Administration', end: false }] : []),
  ]

  return (
    <div className="app-shell">
      <ScrollRestoration />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <div>
            <p className="brand-name">VerityQA</p>
            <p className="brand-caption">221B Quality Street</p>
          </div>
        </div>

        <nav className="primary-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink viewTransition
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                isActive ? 'nav-link nav-link--active' : 'nav-link'
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <ProjectNav />

        <p className="sidebar-note" key={pathname}>{punchlineFor(pathname)}</p>
      </aside>

      <div className="app-body">
        <header className="app-header">
          <div className="app-header__place">
            <p className="app-header__label">VerityQA workspace</p>
            <p className="app-header__value">
              {user?.role === 'ADMIN' ? 'Administrator' : 'Developer'} dashboard
            </p>
          </div>
          <div className="header-actions">
            <span className="environment-tag">
              {import.meta.env.DEV ? 'Local development' : 'Production build'}
            </span>
            <UserMenu />
          </div>
        </header>

        <main className="app-content" id="main-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          <span>VerityQA</span>
          <span>Ship with proof, not hope.</span>
        </footer>
      </div>
    </div>
  )
}
