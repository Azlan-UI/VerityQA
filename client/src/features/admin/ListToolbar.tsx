import type { ReactNode } from 'react'
import { SearchField } from '../../components/common/SearchField'

interface ListToolbarProps {
  label: string
  onSearch: (search: string) => void
  /** Filters that apply at once. */
  children: ReactNode
}

export function ListToolbar({ label, onSearch, children }: ListToolbarProps) {
  return (
    <div className="toolbar">
      <SearchField label={label} onSearch={onSearch} />
      {children}
    </div>
  )
}
