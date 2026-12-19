interface PaginationProps {
  page: number
  limit: number
  total: number
  onChange: (page: number) => void
}

export function Pagination({ page, limit, total, onChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / limit))
  return (
    <div className="pagination">
      <span className="muted">Page {page} of {pages} · {total} total</span>
      {pages > 1 && (
        <div className="row-actions">
          <button className="button button--secondary button--sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
          <button className="button button--secondary button--sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
        </div>
      )}
    </div>
  )
}
