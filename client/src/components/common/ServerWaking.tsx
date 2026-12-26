import { useSyncExternalStore } from 'react'
import { getWaking, onWaking } from '../../lib/serverWaking'

/** Explains the wait when a free server has to start first. */
export function ServerWaking() {
  const isWaking = useSyncExternalStore(onWaking, getWaking)
  return (
    <div className="server-waking" role="status">
      {isWaking && <p className="server-waking__text">Waking up the server. This can take a minute after a quiet period.</p>}
    </div>
  )
}
