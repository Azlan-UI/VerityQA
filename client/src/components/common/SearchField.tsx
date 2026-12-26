import { useEffect, useRef, useState } from 'react'

const WAIT_MS = 300

interface SearchFieldProps {
  label: string
  /** Called with the trimmed text when typing pauses, or at once on Enter. */
  onSearch: (search: string) => void
}

/** Searches while you type, but not for every single letter. */
export function SearchField({ label, onSearch }: SearchFieldProps) {
  const [input, setInput] = useState('')
  const sent = useRef('')
  const timer = useRef<number>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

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
