import { Link } from 'react-router-dom'
import { PageHeader } from '../components/common/PageHeader'

export function NotFoundPage() {
  return (
    <section>
      <PageHeader
        eyebrow="Navigation"
        title="Page not found"
        description="This route does not exist in the current foundation build."
      />
      <div className="card placeholder">
        <p>Use the primary navigation to return to an available screen.</p>
        <Link className="button" to="/">
          Return to dashboard
        </Link>
      </div>
    </section>
  )
}
