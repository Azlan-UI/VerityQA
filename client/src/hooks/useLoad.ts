import { useEffect, useState } from 'react'
import { ApiError } from '../lib/apiClient'

type Loaded<T> = { load: () => Promise<T>; data: T | null; error: string | null }

/** Loads once for each `load`, which must come from useCallback. Late answers are dropped. */
export function useLoad<T>(load: () => Promise<T>): { data: T | null; error: string | null } {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null)

  useEffect(() => {
    let current = true
    load()
      .then((data) => {
        if (current) setLoaded({ load, data, error: null })
      })
      .catch((err) => {
        if (!current) return
        const error = err instanceof ApiError ? err.message : 'The server could not be reached. Check that it is running.'
        setLoaded({ load, data: null, error })
      })
    return () => {
      current = false
    }
  }, [load])

  return loaded?.load === load ? loaded : { data: null, error: null }
}
