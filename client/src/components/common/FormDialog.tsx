import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../../lib/apiClient'
import { letPlay } from '../../lib/motion'

/** How long a dialog takes to leave, in milliseconds (motion.css). */
const LEAVE = 140

interface FormDialogProps {
  title: string
  submitLabel: string
  savingLabel?: string
  danger?: boolean
  wide?: boolean
  children: ReactNode
  /** Rejects to keep the dialog open and show the error. */
  onSubmit: () => Promise<void>
  onClose: () => void
}

/** Modal form on the native dialog element, which traps focus and closes on Escape. */
export function FormDialog({ title, submitLabel, savingLabel = 'Saving…', danger, wide, children, onSubmit, onClose }: FormDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  async function leave() {
    if (saving || closing) return
    setClosing(true)
    await letPlay(LEAVE)
    onClose()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSubmit()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
      setSaving(false)
      // In a long form the message would be out of sight.
      ref.current?.scrollTo({ top: 0 })
    }
  }

  return (
    <dialog
      ref={ref}
      className={`dialog card modal${wide ? ' dialog--wide' : ''}${closing ? ' modal--closing' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        void leave()
      }}
    >
      <h2 className="card__title" id={titleId}>{title}</h2>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
        {children}
        <div className="dialog-actions">
          <button type="button" className="button button--secondary" onClick={() => void leave()} disabled={saving}>Cancel</button>
          <button type="submit" className={danger ? 'button button--danger' : 'button'} disabled={saving || closing}>
            {saving ? savingLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
