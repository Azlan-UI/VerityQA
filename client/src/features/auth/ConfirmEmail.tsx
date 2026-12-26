import { useState, type FormEvent } from 'react'
import { ApiError } from '../../lib/apiClient'

interface ConfirmEmailProps {
  email: string
  onConfirm: (code: string) => Promise<void>
  onBack: () => void
}

export function ConfirmEmail({ email, onConfirm, onBack }: ConfirmEmailProps) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await onConfirm(code)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to confirm the code.')
      setSubmitting(false)
    }
  }

  return (
    <>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <form className="form-grid" onSubmit={onSubmit}>
        <label className="field">
          <span>Code</span>
          <input
            className="input code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            required
            autoFocus
            inputMode="numeric"
            pattern="\d{6}"
            title="6 digits"
            autoComplete="one-time-code"
          />
          <span className="field-hint">We sent a message to {email}. The code works for 15 minutes. Nothing there? Look in your spam folder.</span>
        </label>
        <button className="button" type="submit" disabled={submitting || code.length < 6}>
          {submitting ? 'Checking...' : 'Confirm and create account'}
        </button>
        <button className="text-button" type="button" onClick={onBack}>Change the address or get a new code</button>
      </form>
    </>
  )
}
