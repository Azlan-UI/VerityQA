import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { ApiError } from '../../lib/apiClient'
import { letPlay } from '../../lib/motion'
import { AuthLayout, WALK_IN } from './AuthLayout'
import { ConfirmEmail } from './ConfirmEmail'
import { GoogleButton } from './GoogleButton'
import { PasswordField } from './PasswordField'
import { checkPassword, correctEmail, suggestPassword } from './passwordRules'

type Field = 'name' | 'email' | 'password' | 'repeat'

export function RegisterPage() {
  const { register, confirmRegistration, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const form = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState<Record<Field, string>>({ name: '', email: '', password: '', repeat: '' })
  const [left, setLeft] = useState<Partial<Record<Field, boolean>>>({})
  const [takenEmail, setTakenEmail] = useState<string | null>(null)
  const [readable, setReadable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [registrationId, setRegistrationId] = useState<string | null>(null)
  const [entering, setEntering] = useState(false)

  if (isAuthenticated && !submitting) return <Navigate to="/" replace />

  const { password } = values
  const name = values.name.trim()
  const email = values.email.trim()
  const strength = checkPassword(password, { name, email })
  const meantEmail = correctEmail(email)
  const problems: Record<Field, string | null> = {
    name: name.length < 2 || !/\p{L}/u.test(name) ? 'Enter your name, with at least 2 characters.' : null,
    email: !/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(email)
      ? 'Enter a full email address, such as name@example.com.'
      : email.toLowerCase() === takenEmail ? 'This email address already has an account.' : null,
    password: strength.valid ? null : 'Choose a password that meets every point below.',
    repeat: values.repeat === '' ? 'Type the password again.' : values.repeat !== password ? 'The passwords are not the same.' : null,
  }
  const shown = (field: Field) => (left[field] ? problems[field] : null)
  const change = (field: Field) => (value: string) => setValues((current) => ({ ...current, [field]: value }))
  /** A problem is shown when the field is left, not while it is being filled in. */
  const leave = (field: Field) => () => values[field] && setLeft((current) => ({ ...current, [field]: true }))

  function suggest() {
    const suggestion = suggestPassword({ name, email })
    setValues((current) => ({ ...current, password: suggestion, repeat: suggestion }))
    setReadable(true)
  }

  async function enter() {
    setEntering(true)
    await letPlay(WALK_IN)
    navigate('/', { replace: true, viewTransition: true })
  }

  async function onConfirm(code: string) {
    if (!registrationId) return
    // Keeps this page until the door has opened.
    setSubmitting(true)
    try {
      await confirmRegistration(registrationId, code)
    } catch (err) {
      setSubmitting(false)
      throw err
    }
    await enter()
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const wrong = (['name', 'email', 'password', 'repeat'] as const).findIndex((field) => problems[field])
    if (wrong >= 0) {
      setLeft({ name: true, email: true, password: true, repeat: true })
      form.current?.querySelectorAll('input')[wrong].focus()
      return
    }
    setSubmitting(true)
    try {
      const pending = await register(name, email, password)
      if (pending) {
        setRegistrationId(pending)
        setSubmitting(false)
        return
      }
      await enter()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setTakenEmail(email.toLowerCase())
        setLeft((current) => ({ ...current, email: true }))
      }
      setError(err instanceof ApiError ? err.message : 'Unable to create account.')
      setSubmitting(false)
    }
  }

  if (registrationId) {
    return (
      <AuthLayout
        entering={entering}
        title="Check your email"
        description="Enter the code we sent you to finish."
        footer={<>Already have an account? <Link viewTransition to="/login" state={{ settled: true }}>Sign in</Link></>}
      >
        <ConfirmEmail email={email} onConfirm={onConfirm} onBack={() => setRegistrationId(null)} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      entering={entering}
      title="Create account"
      description="Register as a developer to manage your projects."
      footer={<>Already have an account? <Link viewTransition to="/login" state={{ settled: true }}>Sign in</Link></>}
    >
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <form ref={form} className="form-grid" onSubmit={onSubmit} noValidate>
        <label className="field">
          <span>Name</span>
          <input className="input" value={values.name} onChange={(e) => change('name')(e.target.value)} onBlur={leave('name')} required maxLength={120} autoComplete="name" aria-invalid={shown('name') ? true : undefined} />
          {shown('name') ? <span className="field-error">{shown('name')}</span> : <span className="field-hint">Your full name, as others should see it.</span>}
        </label>
        <div className="field">
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={values.email} onChange={(e) => change('email')(e.target.value)} onBlur={leave('email')} required maxLength={255} autoComplete="email" aria-invalid={shown('email') ? true : undefined} />
            {shown('email') ? <span className="field-error">{shown('email')}</span> : <span className="field-hint">You sign in with this address.</span>}
          </label>
          {meantEmail && (
            <p className="field-hint" role="status">
              Did you mean <button type="button" className="text-button" onClick={() => change('email')(meantEmail)}>{meantEmail}</button>?
            </p>
          )}
        </div>
        <PasswordField label="Password" value={password} onChange={change('password')} onBlur={leave('password')} autoComplete="new-password" error={shown('password')} visible={readable}>
          <div className="password-tools">
            <button type="button" className="text-button" onClick={suggest}>Suggest a strong password</button>
            <button type="button" className="text-button" aria-pressed={readable} onClick={() => setReadable(!readable)}>{readable ? 'Hide passwords' : 'Show passwords'}</button>
          </div>
          <div className="strength" data-level={password ? strength.level : 0}>
            <span className="strength__bar" aria-hidden="true"><span /><span /><span /><span /></span>
            <span className="strength__label" role="status">{password ? strength.label : 'Strength'}</span>
          </div>
          <ul className="password-rules">
            {strength.rules.map(({ label, met }) => (
              <li key={label} className={met ? 'password-rules__met' : undefined}>{label}<span className="sr-only">{met ? ': met' : ': not met yet'}</span></li>
            ))}
          </ul>
        </PasswordField>
        <PasswordField label="Repeat password" value={values.repeat} onChange={change('repeat')} onBlur={leave('repeat')} autoComplete="new-password" error={shown('repeat')} visible={readable} hint={readable && password && !problems.repeat ? 'Save this password before you go on, for example in your browser.' : undefined} />
        <button className="button" type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <GoogleButton disabled={submitting} />
    </AuthLayout>
  )
}
