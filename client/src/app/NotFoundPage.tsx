import { Link } from 'react-router-dom'
import { PageHeader } from '../components/common/PageHeader'

export function NotFoundPage() {
  return (
    <section>
      <PageHeader
        eyebrow="Navigation"
        title="Page not found"
        description="There is nothing at this address."
      />
      <div className="card empty-state">
        <p>The link may be old, or the address may have a typing error.</p>
        <Link viewTransition className="button" to="/">
          Return to dashboard
        </Link>
      </div>
    </section>
  )
}
