import type { ReactNode } from 'react'
import { SearchField } from '../../components/common/SearchField'

interface ListToolbarProps {
  label: string
  search: string
  onSearch: (search: string) => void
  /** Filters that apply at once. */
  children: ReactNode
}

export function ListToolbar({ label, search, onSearch, children }: ListToolbarProps) {
  return (
    <div className="toolbar">
      <SearchField label={label} value={search} onSearch={onSearch} />
      {children}
    </div>
  )
}
