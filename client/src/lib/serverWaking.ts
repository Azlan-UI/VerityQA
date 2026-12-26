/**
 * A free server sleeps when nobody has used it for a while, and needs up to a
 * minute to start. The first request then waits here, so it does not fail.
 */
const AWAKE_MS = 10 * 60_000
const SHOW_AFTER_MS = 2_500
const TRY_MS = 60_000
const RETRY_MS = 2_000
const GIVE_UP_MS = 150_000

let lastAnswer = -Infinity
let pending: Promise<void> | null = null
let isWaking = false
const listeners = new Set<() => void>()

function setWaking(value: boolean) {
  if (isWaking === value) return
  isWaking = value
  listeners.forEach((listener) => listener())
}

export const getWaking = () => isWaking

export function onWaking(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function markAwake() {
  lastAnswer = Date.now()
}

/** While a server starts, its host answers in its place, usually with a page. */
const isFromHost = (response: Response) =>
  response.headers.has('x-render-routing') || !!response.headers.get('content-type')?.includes('text/html')

async function wake(url: string) {
  const timer = setTimeout(() => setWaking(true), SHOW_AFTER_MS)
  try {
    for (const end = Date.now() + GIVE_UP_MS; Date.now() < end; ) {
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TRY_MS) })
        if (!isFromHost(response)) return
      } catch (error) {
        // Without a connection, the real request explains the problem.
        if (!(error instanceof DOMException && error.name === 'TimeoutError')) return
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    }
  } finally {
    clearTimeout(timer)
    setWaking(false)
  }
}

/** Resolves at once while the server has answered recently. */
export async function waitUntilAwake(url: string): Promise<void> {
  if (Date.now() - lastAnswer < AWAKE_MS) return
  pending ??= wake(url).finally(() => {
    pending = null
  })
  await pending
}
