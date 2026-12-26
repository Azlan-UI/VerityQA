import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export function ProtectedRoute() {
  const { isAuthenticated, loading, mayBeSignedIn } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="page-loading" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <span>Loading session...</span>
      </div>
    )
  }

  if (!isAuthenticated && mayBeSignedIn) {
    return (
      <main className="page-loading">
        <h1>VerityQA's server is not answering</h1>
        <p>You are still signed in and your projects are saved. Check that the server is running, then try again.</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>Try again</button>
      </main>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
