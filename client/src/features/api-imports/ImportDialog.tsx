import { useState } from 'react'
import { FormDialog } from '../../components/common/FormDialog'
import { ApiError, apiImportsApi } from '../../lib/apiClient'
import type { ApiImportResult, Connection } from '../../types/api'

const MAX_FILE_BYTES = 5 * 1024 * 1024

interface ImportDialogProps {
  projectId: string
  connections: Connection[]
  onClose: () => void
  onDone: (result: ApiImportResult) => void
}

export function ImportDialog({ projectId, connections, onClose, onDone }: ImportDialogProps) {
  const [connectionId, setConnectionId] = useState(connections[0]?.id ?? '')
  const [file, setFile] = useState<File | null>(null)

  async function save() {
    if (!file) return
    if (file.size > MAX_FILE_BYTES) throw new ApiError('This file is larger than 5 MB.')
    onDone(await apiImportsApi.importFile(projectId, connectionId, file))
  }

  return (
    <FormDialog title="Import API file" submitLabel="Import" onSubmit={save} onClose={onClose}>
      <label className="field"><span>Connection</span>
        <select className="input" value={connectionId} onChange={(e) => setConnectionId(e.target.value)} required>
          {connections.map((connection) => (
            <option key={connection.id} value={connection.id}>{connection.name}</option>
          ))}
        </select>
        <span className="field-hint">The website or API that these endpoints belong to.</span>
      </label>
      <label className="field"><span>File</span>
        <input className="input" type="file" accept=".json,.yaml,.yml" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        <span className="field-hint">A Postman collection (v2.1 JSON) or OpenAPI 3 file (JSON or YAML), up to 5 MB.</span>
      </label>
      <p className="muted">VerityQA only reads the file. It doesn't call your API or run any scripts. Importing again updates endpoints that already exist.</p>
    </FormDialog>
  )
}
