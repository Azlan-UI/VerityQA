import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../context/AuthContext'
import { useApiStatus } from '../../hooks/useApiStatus'

export function DashboardPage() {
  const api = useApiStatus()
  const { user } = useAuth()

  return (
    <section>
      <PageHeader
        eyebrow="Dashboard"
        title={`Welcome${user?.name ? `, ${user.name}` : ''}`}
        description="Manage your VerityQA projects from this workspace. Project data and permissions are enforced by the backend."
      />

      <div className="card-grid">
        <article className="card">
          <div className="card-heading">
            <h2 className="card__title">API connection</h2>
            <StatusBadge
              tone={
                api.state === 'online'
                  ? 'success'
                  : api.state === 'offline'
                    ? 'danger'
                    : 'neutral'
              }
            >
              {api.state === 'online'
                ? 'Online'
                : api.state === 'offline'
                  ? 'Offline'
                  : 'Checking'}
            </StatusBadge>
          </div>
          {api.state === 'online' ? (
            <p className="muted">
              {api.data?.name} v{api.data?.version} is responding.
            </p>
          ) : api.state === 'offline' ? (
            <p className="muted">
              The API could not be reached. Start the NestJS server with{' '}
              <code>npm run dev:server</code>.
            </p>
          ) : (
            <p className="muted">Contacting the NestJS API...</p>
          )}
        </article>

        <article className="card">
          <h2 className="card__title">Account</h2>
          <p className="muted">
            Signed in as <strong>{user?.email}</strong>.
          </p>
          <StatusBadge tone={user?.role === 'ADMIN' ? 'warning' : 'neutral'}>
            {user?.role}
          </StatusBadge>
        </article>

        <article className="card">
          <h2 className="card__title">Projects</h2>
          <p className="muted">
            Create, edit, archive, and review project workspaces you are authorized to access.
          </p>
          <Link className="button button--secondary" to="/projects">
            Go to projects
          </Link>
        </article>
      </div>
    </section>
  )
}
