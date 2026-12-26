import { useId, useState, type ReactNode } from 'react'

interface PasswordFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  error?: string | null
  onBlur?: () => void
  /** Whether the text can be read. Left out, the field has its own switch. */
  visible?: boolean
  children?: ReactNode
}

export function PasswordField({ label, value, onChange, autoComplete, hint, error, onBlur, visible, children }: PasswordFieldProps) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const readable = visible ?? shown
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          className="input"
          type={readable ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
          onBlur={() => {
            setCapsLock(false)
            onBlur?.()
          }}
          required
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
        />
        {visible === undefined && (
          <button type="button" className="password-input__switch" aria-pressed={shown} aria-label={`Show ${label.toLowerCase()}`} onClick={() => setShown(!shown)}>
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      <div id={`${id}-help`}>
        {error && <p className="field-error">{error}</p>}
        {capsLock && <p className="field-error" role="status">Caps Lock is on.</p>}
        {hint && !error && <p className="field-hint">{hint}</p>}
      </div>
      {children}
    </div>
  )
}
