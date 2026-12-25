import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ProjectNav } from './ProjectNav'

export function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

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

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            V
          </span>
          <div>
            <p className="brand-name">VerityQA</p>
            <p className="brand-caption">Quality workspace</p>
          </div>
        </div>

        <nav className="primary-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink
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

        <p className="sidebar-note">
          Authenticated workspace. Access is enforced by backend roles and ownership checks.
        </p>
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
                  <button type="button" className="user-menu__item" onClick={onLogout}>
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
          <span>CS-301L semester project</span>
        </footer>
      </div>
    </div>
  )
}
