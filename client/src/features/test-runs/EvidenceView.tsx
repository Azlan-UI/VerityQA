import { useEffect, useState } from 'react'
import { ApiError, testRunsApi } from '../../lib/apiClient'
import { saveFile } from '../../lib/saveFile'
import type { Evidence } from '../../types/api'

const LABELS = { SCREENSHOT: 'Screenshot', LOG: 'Log', TRACE: 'Trace' } as const

type Opened = { kind: 'SCREENSHOT'; url: string } | { kind: 'LOG'; text: string }

/** Evidence needs the access token, so plain links cannot load it. */
export function EvidenceView({ evidence, title }: { evidence: Evidence[]; title: string }) {
  const [opened, setOpened] = useState<Opened | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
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
    setLoadingId(id)
    setError(null)
    try {
      const file = await testRunsApi.loadEvidence(id)
      if (kind === 'LOG') {
        setOpened({ kind, text: await file.text() })
      } else if (kind === 'SCREENSHOT') {
        setOpened({ kind, url: URL.createObjectURL(file) })
      } else {
        saveFile(file, 'trace.zip')
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load the file.')
    } finally {
      setLoadingId(null)
    }
  }

  if (evidence.length === 0) return null
  return (
    <div className={opened ? undefined : 'no-print'}>
      <h3 className="list-title">Evidence</h3>
      <div className="row-actions evidence-actions">
        {evidence.map((item) => (
          <button
            key={item.id}
            className="button button--secondary button--sm"
            disabled={loadingId !== null}
            aria-expanded={item.kind === 'TRACE' ? undefined : opened?.kind === item.kind}
            onClick={() => void open(item)}
          >
            {item.id === loadingId ? 'Loading...' : item.kind === 'TRACE' ? 'Download trace' : `${opened?.kind === item.kind ? 'Hide' : 'Show'} ${LABELS[item.kind].toLowerCase()}`}
          </button>
        ))}
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {opened?.kind === 'SCREENSHOT' && <img className="evidence-image" loading="lazy" decoding="async" src={opened.url} alt={`The page at the end of "${title}"`} />}
      {opened?.kind === 'LOG' && <pre className="code-block">{opened.text}</pre>}
    </div>
  )
}
