import { useEffect, useState } from 'react'
import { getApiInfo } from '../lib/apiClient'
import type { ApiInfo } from '../types/api'

type ApiStatus =
  | { state: 'checking' }
  | { state: 'online'; data: ApiInfo }
  | { state: 'offline'; error: string }

export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>({ state: 'checking' })

  useEffect(() => {
    const controller = new AbortController()

    getApiInfo(controller.signal)
      .then((data) => {
        setStatus({ state: 'online', data })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }

        setStatus({
          state: 'offline',
          error:
            error instanceof Error
              ? error.message
              : 'Unable to reach the VerityQA API',
        })
      })

    return () => {
      controller.abort()
    }
  }, [])

  return status
}
