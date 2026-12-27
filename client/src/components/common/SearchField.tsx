import { useEffect, useRef, useState } from 'react'

const WAIT_MS = 300

interface SearchFieldProps {
  label: string
  /** What is searched for now. It changes from outside too, such as with the Back button. */
  value: string
  /** Called with the trimmed text when typing pauses, or at once on Enter. */
  onSearch: (search: string) => void
}

/** Searches while you type, but not for every single letter. */
export function SearchField({ label, value, onSearch }: SearchFieldProps) {
  const [input, setInput] = useState(value)
  const sent = useRef(value)
  const timer = useRef<number>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    // The answer to what was typed here must not replace what was typed since.
    if (value === sent.current) return
    window.clearTimeout(timer.current)
    sent.current = value
    setInput(value)
  }, [value])

  function search(text: string) {
    window.clearTimeout(timer.current)
    if (text.trim() === sent.current) return
    sent.current = text.trim()
    onSearch(sent.current)
  }

  // The filters of the page may have changed since the timer was started.
  const latest = useRef(search)
  useEffect(() => {
    latest.current = search
  })

  return (
    <label className="field toolbar__search">
      <span className="sr-only">{label}</span>
      <input
        className="input"
        type="search"
        placeholder={label}
        maxLength={160}
        value={input}
        onChange={(e) => {
          const text = e.target.value
          setInput(text)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => latest.current(text), WAIT_MS)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          search(input)
        }}
      />
    </label>
  )
}
