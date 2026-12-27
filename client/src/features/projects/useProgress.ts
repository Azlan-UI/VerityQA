import { useCallback, useEffect } from 'react'
import { useLoad } from '../../hooks/useLoad'
import { DATA_CHANGED } from '../../lib/apiClient'
import { loadProgress } from './progress'

const POLL_MS = 5000

/** The progress of a project. It follows every change made here, and whatever runs in the background. */
export function useProgress(projectId: string) {
  const load = useCallback(() => loadProgress(projectId), [projectId])
  const { data, error, reload } = useLoad(load)

  useEffect(() => {
    window.addEventListener(DATA_CHANGED, reload)
    return () => window.removeEventListener(DATA_CHANGED, reload)
  }, [reload])

  const busy = data?.busy
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => {
      if (!document.hidden) reload()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [busy, reload])

  return { data, error, reload }
}
