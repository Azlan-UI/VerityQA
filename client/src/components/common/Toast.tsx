import { useEffect, useRef, useState } from 'react'
import { letPlay } from '../../lib/motion'

const SHOWN_MS = 7000
/** How long it takes to leave, in milliseconds (motion.css). */
const LEAVE = 160

interface ToastProps {
  /** Null when there is nothing to say. */
  text: string | null
  onClose: () => void
}

/** Says that something worked, without moving the page. It waits for whoever points at it. */
export function Toast({ text, onClose }: ToastProps) {
  // Always in the page, because screen readers only notice changes inside a region they know.
  return <div className="toast-region" role="status">{text && <Message key={text} text={text} onClose={onClose} />}</div>
}

function Message({ text, onClose }: { text: string; onClose: () => void }) {
  const [held, setHeld] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    if (held || leaving) return
    const timer = setTimeout(() => setLeaving(true), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [held, leaving])

  useEffect(() => {
    if (!leaving) return
    let current = true
    void letPlay(LEAVE).then(() => current && close.current())
    return () => {
      current = false
    }
  }, [leaving])

  return (
    <div
      className={leaving ? 'toast toast--leaving' : 'toast'}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <p>{text}</p>
      <button type="button" className="toast__close" aria-label="Close message" onClick={() => setLeaving(true)}>×</button>
    </div>
  )
}
