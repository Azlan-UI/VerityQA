import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../lib/apiClient'

type Loaded<T> = { load: () => Promise<T>; data: T | null; error: string | null }

/** The newest data, also while the answer to other filters is on its way. */
export function useList<T>(load: () => Promise<T>) {
  return useLoad(load, true)
}

/**
 * Loads once for each `load`, which must come from useCallback. Late answers are dropped.
 * `reload` asks again and keeps the old data until the answer is there.
 */
export function useLoad<T>(load: () => Promise<T>, keepOld = false): { data: T | null; error: string | null; reload: () => void } {
  const [version, setVersion] = useState(0)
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
  }, [load, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const { data, error } = loaded && (keepOld || loaded.load === load) ? loaded : { data: null, error: null }
  return { data, error, reload }
}
