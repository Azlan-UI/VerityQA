import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { BrandMark } from '../visuals/CaseIcon'
import { isMotionOn, setMotion } from '../../lib/motion'
import { punchlineFor } from './punchlines'
import { ProjectNav } from './ProjectNav'

export function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [motionOn, setMotionOn] = useState(isMotionOn)

  const navItems = [
    { to: '/', label: 'Dashboard', end: true },
    { to: '/projects', label: 'Projects', end: false },
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Administration', end: false }] : []),
  ]

  async function onLogout() {
    setMenuOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  function toggleMotion() {
    setMotion(!motionOn)
    setMotionOn(!motionOn)
  }

  return (
    <div className="app-shell">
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
          <div>
            <p className="app-header__label">VerityQA workspace</p>
            <p className="app-header__value">
              {user?.role === 'ADMIN' ? 'Administrator' : 'Developer'} dashboard
            </p>
          </div>
          <div className="header-actions">
            <span className="environment-tag">
              {import.meta.env.DEV ? 'Local development' : 'Production build'}
            </span>
            <div className="user-menu">
              <button
                type="button"
                className="user-menu__button"
                aria-label={`${user?.name ?? 'Account'} ${user?.role ?? ''}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="user-avatar" aria-hidden="true">
                  {(user?.name || 'U').slice(0, 1).toUpperCase()}
                </span>
                <span className="user-menu__meta">
                  <span className="user-menu__name">{user?.name}</span>
                  <span className="user-menu__role">{user?.role}</span>
                </span>
              </button>
              {menuOpen && (
                <div className="user-menu__dropdown" role="menu">
                  <div className="user-menu__email">{user?.email}</div>
                  <button type="button" role="menuitemcheckbox" aria-checked={motionOn} className="user-menu__item user-menu__switch" onClick={toggleMotion}>
                    Animations <span aria-hidden="true">{motionOn ? 'On' : 'Off'}</span>
                  </button>
                  <button type="button" role="menuitem" className="user-menu__item" onClick={onLogout}>
                    Sign out
                  </button>
                </div>
              )}
            </div>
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
