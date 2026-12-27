import { useEffect, useMemo } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

type Filters = Record<string, string | number> & { page: number }

/** The last filters of each list, so that the link back to it opens the same one. */
const lastFilters = new Map<string, string>()

/** The address of a list, with the filters it had when it was last seen. */
export function listAddress(path: string): string {
  const query = lastFilters.get(path)
  return query ? `${path}?${query}` : path
}

/**
 * The search, filters and page number of a list, kept in the address. So the Back button,
 * a reload and a copied address show the same list. `none` must be a constant; what equals
 * it stays out of the address. Any change but the one of the page starts at page 1.
 */
export function useFilters<T extends Filters>(none: T): [T, (change: Partial<T>) => void] {
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()

  const filters = useMemo(() => {
    const read = Object.keys(none).map((name) => [name, params.get(name) ?? none[name]])
    // Anybody can write anything in an address. The server checks the other values.
    const page = Number(params.get('page'))
    return { ...Object.fromEntries(read), page: Number.isSafeInteger(page) && page > 0 ? page : 1 } as T
  }, [params, none])

  useEffect(() => {
    lastFilters.set(pathname, write(new URLSearchParams(), filters, none).toString())
  }, [pathname, filters, none])

  function change(next: Partial<T>) {
    setParams((now) => write(new URLSearchParams(now), { ...filters, page: 1, ...next }, none), { replace: true, preventScrollReset: true })
  }

  return [filters, change]
}

function write<T extends Filters>(query: URLSearchParams, filters: T, none: T): URLSearchParams {
  for (const [name, value] of Object.entries(filters)) {
    if (value === none[name]) query.delete(name)
    else query.set(name, String(value))
  }
  return query
}
