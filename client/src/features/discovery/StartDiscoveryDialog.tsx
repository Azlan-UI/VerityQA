import { useState } from 'react'
import { FormDialog } from '../../components/common/FormDialog'
import { discoveryApi } from '../../lib/apiClient'
import type { Connection, DiscoveryRun, Environment } from '../../types/api'

export interface DiscoveryTarget {
  connection: Connection
  environment: Environment
}

interface StartDiscoveryDialogProps {
  projectId: string
  targets: DiscoveryTarget[]
  onClose: () => void
  onDone: (run: DiscoveryRun) => void
}

export function StartDiscoveryDialog({ projectId, targets, onClose, onDone }: StartDiscoveryDialogProps) {
  const [environmentId, setEnvironmentId] = useState(targets[0].environment.id)
  const [paths, setPaths] = useState('')
  const [maxPages, setMaxPages] = useState('50')
  const [maxDepth, setMaxDepth] = useState('3')

  async function start() {
    const target = targets.find(({ environment }) => environment.id === environmentId)
    if (!target) return
    onDone(
      await discoveryApi.start(projectId, {
        connectionId: target.connection.id,
        environmentId,
        startPaths: paths.split(/\s+/).filter(Boolean),
        maxPages: Number(maxPages),
        maxDepth: Number(maxDepth),
      }),
    )
  }

  return (
    <FormDialog title="Start discovery" submitLabel="Start" onSubmit={start} onClose={onClose}>
      <label className="field"><span>Environment</span>
        <select className="input" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)} required>
          {targets.map(({ connection, environment }) => (
            <option key={environment.id} value={environment.id}>
              {connection.name}: {environment.name} ({environment.baseUrl})
            </option>
          ))}
        </select>
        <span className="field-hint">The site to look through. Only enabled environments are listed.</span>
      </label>
      <label className="field"><span>Maximum pages</span>
        <input className="input" type="number" min={1} max={50} value={maxPages} onChange={(e) => setMaxPages(e.target.value)} required />
        <span className="field-hint">When to stop, from 1 to 50. Start with 10 for a quick look.</span>
      </label>
      <label className="field"><span>Maximum depth</span>
        <input className="input" type="number" min={0} max={3} value={maxDepth} onChange={(e) => setMaxDepth(e.target.value)} required />
        <span className="field-hint">How many links to follow from the start page. 0 opens only the start pages.</span>
      </label>
      <label className="field"><span>Extra pages (optional)</span>
        <textarea className="input" rows={2} value={paths} onChange={(e) => setPaths(e.target.value)} placeholder="/help" />
        <span className="field-hint">Pages that nothing links to. One path per line, starting with /.</span>
      </label>
      <p className="muted">VerityQA opens about one page per second for up to 10 minutes. It only reads: it doesn't click, sign in or submit forms.</p>
    </FormDialog>
  )
}
