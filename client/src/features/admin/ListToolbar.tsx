import { useState, type FormEvent, type ReactNode } from 'react'

interface ListToolbarProps {
  label: string
  onSearch: (search: string) => void
  /** Filters that apply at once. */
  children: ReactNode
}

export function ListToolbar({ label, onSearch, children }: ListToolbarProps) {
  const [input, setInput] = useState('')

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    onSearch(input.trim())
  }

  return (
    <form className="toolbar" onSubmit={onSubmit}>
      <label className="field toolbar__search">
        <span className="sr-only">{label}</span>
        <input className="input" type="search" placeholder={label} maxLength={160} value={input} onChange={(e) => setInput(e.target.value)} />
      </label>
      {children}
      <button className="button button--secondary" type="submit">Search</button>
    </form>
  )
}
