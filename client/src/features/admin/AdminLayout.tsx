import { NavLink, Outlet } from 'react-router-dom'
import { NotFoundPage } from '../../app/NotFoundPage'
import { PageHeader } from '../../components/common/PageHeader'
import { useAuth } from '../../context/AuthContext'

const SECTIONS = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/projects', label: 'Projects' },
  { to: '/admin/audit-log', label: 'Audit log' },
]

/** The server refuses developers too; this only keeps them from seeing empty screens. */
export function AdminLayout() {
  const { user } = useAuth()
  if (user?.role !== 'ADMIN') return <NotFoundPage />

  return (
    <section>
      <PageHeader
        eyebrow="Administration"
        title="Administration"
        description="Watch the system, manage accounts and projects, and review who changed what."
      />
      <nav className="tabs" aria-label="Administration">
        {SECTIONS.map(({ to, label }) => (
          <NavLink viewTransition key={to} to={to} end className={({ isActive }) => (isActive ? 'nav-link nav-link--active' : 'nav-link')}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </section>
  )
}
