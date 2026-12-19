import { useEffect, useState } from 'react'
import { ApiError, testRunsApi } from '../../lib/apiClient'
import type { Evidence } from '../../types/api'

const LABELS = { SCREENSHOT: 'Screenshot', LOG: 'Log', TRACE: 'Trace' } as const

type Opened = { kind: 'SCREENSHOT'; url: string } | { kind: 'LOG'; text: string }

/** Evidence needs the access token, so plain links cannot load it. */
export function EvidenceView({ evidence, title }: { evidence: Evidence[]; title: string }) {
  const [opened, setOpened] = useState<Opened | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = opened?.kind === 'SCREENSHOT' ? opened.url : null

  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])

  async function open({ id, kind }: Evidence) {
    if (opened?.kind === kind) {
      setOpened(null)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const file = await testRunsApi.loadEvidence(id)
      if (kind === 'LOG') {
        setOpened({ kind, text: await file.text() })
      } else if (kind === 'SCREENSHOT') {
        setOpened({ kind, url: URL.createObjectURL(file) })
      } else {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(file)
        link.download = 'trace.zip'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load the file.')
    } finally {
      setBusy(false)
    }
  }

  if (evidence.length === 0) return null
  return (
    <div>
      <h3 className="list-title">Evidence</h3>
      <div className="row-actions evidence-actions">
        {evidence.map((item) => (
          <button
            key={item.id}
            className="button button--secondary button--sm"
            disabled={busy}
            aria-expanded={item.kind === 'TRACE' ? undefined : opened?.kind === item.kind}
            onClick={() => void open(item)}
          >
            {item.kind === 'TRACE' ? 'Download trace' : `${opened?.kind === item.kind ? 'Hide' : 'Show'} ${LABELS[item.kind].toLowerCase()}`}
          </button>
        ))}
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {opened?.kind === 'SCREENSHOT' && <img className="evidence-image" src={opened.url} alt={`The page at the end of "${title}"`} />}
      {opened?.kind === 'LOG' && <pre className="code-block">{opened.text}</pre>}
    </div>
  )
}
