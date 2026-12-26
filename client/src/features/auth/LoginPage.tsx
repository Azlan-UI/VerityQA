import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { ApiError } from '../../lib/apiClient'
import { letPlay } from '../../lib/motion'
import { AuthLayout, WALK_IN } from './AuthLayout'
import { PasswordField } from './PasswordField'

export function LoginPage() {
  const { login, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [entering, setEntering] = useState(false)

  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  // Whoever signs in here first walks through the door.
  if (isAuthenticated && !submitting) return <Navigate to={from} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(email.trim(), password)
      setEntering(true)
      await letPlay(WALK_IN)
      navigate(from, { replace: true, viewTransition: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.')
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      entering={entering}
      title="Sign in"
      description="Access your developer workspace."
      footer={<>Need an account? <Link to="/register">Create one</Link></>}
    >
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <form className="form-grid" onSubmit={onSubmit}>
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <span className="field-hint">The email address you registered with.</span>
        </label>
        <PasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          hint="Your VerityQA password, not the one of a site you test."
        />
        <button className="button" type="submit" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  )
}
