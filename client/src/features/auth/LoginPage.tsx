import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { ApiError } from '../../lib/apiClient'
import { letPlay } from '../../lib/motion'
import { AuthLayout, WALK_IN } from './AuthLayout'
import { GoogleButton } from './GoogleButton'
import { takeGoogleReturn } from './googleSignIn'
import { PasswordField } from './PasswordField'

export function LoginPage() {
  const { login, loginWithGoogle, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [entering, setEntering] = useState(false)

  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  const signIn = useCallback(async (work: () => Promise<void>, target: string) => {
    setError(null)
    setSubmitting(true)
    try {
      await work()
      setEntering(true)
      await letPlay(WALK_IN)
      navigate(target, { replace: true, viewTransition: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.')
      setSubmitting(false)
    }
  }, [navigate])

  useEffect(() => {
    const answer = takeGoogleReturn()
    if (!answer) return
    if ('error' in answer) setError(answer.error)
    else void signIn(() => loginWithGoogle(answer.credential, answer.nonce), answer.from)
  }, [signIn, loginWithGoogle])

  // Whoever signs in here first walks through the door.
  if (isAuthenticated && !submitting) return <Navigate to={from} replace />

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void signIn(() => login(email.trim(), password), from)
  }

  return (
    <AuthLayout
      entering={entering}
      title="Sign in"
      description="Access your developer workspace."
      footer={<>Need an account? <Link viewTransition to="/register" state={{ settled: true }}>Create one</Link></>}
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
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <GoogleButton disabled={submitting} from={from} />
    </AuthLayout>
  )
}
