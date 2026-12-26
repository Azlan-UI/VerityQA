import { useState } from 'react'
import { FormDialog } from '../../components/common/FormDialog'
import { connectionsApi } from '../../lib/apiClient'
import type {
  Connection,
  ConnectionKind,
  Environment,
  EnvironmentType,
} from '../../types/api'

const CONNECTION_HINTS: Record<ConnectionKind, string> = {
  WEBSITE: 'Pages that people open in a browser.',
  API: 'Addresses that programs call, which answer with data.',
  BOTH: 'A site with pages and an API. Choose this if you are not sure.',
}

const ENVIRONMENT_HINTS: Record<EnvironmentType, string> = {
  DEVELOPMENT: 'The copy that developers are still changing.',
  STAGING: 'A copy of the live site for the last check before a release.',
  TESTING: 'A copy with made-up data, only for testing.',
  PRODUCTION: 'The live site that real people use. It stays disabled until you enable it.',
}

interface DialogProps {
  projectId: string
  onClose: () => void
  onDone: (notice: string) => void
}

export function ConnectionDialog({ projectId, connection, onClose, onDone }: DialogProps & { connection?: Connection }) {
  const [name, setName] = useState(connection?.name ?? '')
  const [kind, setKind] = useState<ConnectionKind>(connection?.kind ?? 'WEBSITE')
  const [hosts, setHosts] = useState(connection?.allowedHosts.join('\n') ?? '')
  const [confirmed, setConfirmed] = useState(false)

  async function save() {
    const payload = { name, kind, allowedHosts: hosts.split(/[\s,]+/).filter(Boolean) }
    if (connection) {
      await connectionsApi.update(projectId, connection.id, payload)
    } else {
      await connectionsApi.create(projectId, { ...payload, authorizationConfirmed: confirmed })
    }
    onDone(connection ? 'Connection updated.' : 'Connection created. Add an environment to it next.')
  }

  return (
    <FormDialog
      title={connection ? 'Edit connection' : 'New connection'}
      submitLabel={connection ? 'Save changes' : 'Create connection'}
      onSubmit={save}
      onClose={onClose}
    >
      <label className="field"><span>Name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Shop website" required minLength={2} maxLength={120} />
        <span className="field-hint">A name for this website or API, so that you recognise it in lists.</span>
      </label>
      <label className="field"><span>Type</span>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as ConnectionKind)}>
          <option value="WEBSITE">Website</option>
          <option value="API">API</option>
          <option value="BOTH">Website and API</option>
        </select>
        <span className="field-hint">{CONNECTION_HINTS[kind]}</span>
      </label>
      <label className="field"><span>Allowed hosts</span>
        <textarea className="input" rows={3} value={hosts} onChange={(e) => setHosts(e.target.value)} placeholder="staging.example.com" required />
        <span className="field-hint">The site's address without https:// or a path, one per line. VerityQA contacts only these hosts. Add both forms if the site uses www. Local and private addresses aren't supported.</span>
      </label>
      {!connection && (
        <label className="checkbox">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required />
          <span>I own this application or am authorized to test it.</span>
        </label>
      )}
    </FormDialog>
  )
}

export function EnvironmentDialog({ projectId, connection, environment, onClose, onDone }: DialogProps & { connection: Connection; environment?: Environment }) {
  const [name, setName] = useState(environment?.name ?? '')
  const [type, setType] = useState<EnvironmentType>(environment?.type ?? 'STAGING')
  const [baseUrl, setBaseUrl] = useState(environment?.baseUrl ?? `https://${connection.allowedHosts[0]}`)
  const [confirmed, setConfirmed] = useState(false)

  // The API asks for confirmation again when a live production target moves.
  const movesLiveProduction =
    environment?.type === 'PRODUCTION' &&
    environment.status === 'ENABLED' &&
    type === 'PRODUCTION' &&
    baseUrl.trim() !== environment.baseUrl

  async function save() {
    const payload = { name, type, baseUrl }
    if (environment) {
      await connectionsApi.updateEnvironment(projectId, connection.id, environment.id, {
        ...payload,
        ...(movesLiveProduction ? { confirmProduction: confirmed } : {}),
      })
    } else {
      await connectionsApi.createEnvironment(projectId, connection.id, payload)
    }
    onDone(environment ? 'Environment updated.' : 'Environment added.')
  }

  return (
    <FormDialog
      title={environment ? 'Edit environment' : `Add environment to ${connection.name}`}
      submitLabel={environment ? 'Save changes' : 'Add environment'}
      onSubmit={save}
      onClose={onClose}
    >
      <label className="field"><span>Name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Staging" required minLength={2} maxLength={80} />
        <span className="field-hint">Which copy of the site this is, such as "Live site" or "Staging server".</span>
      </label>
      <label className="field"><span>Type</span>
        <select className="input" value={type} onChange={(e) => setType(e.target.value as EnvironmentType)}>
          <option value="DEVELOPMENT">Development</option>
          <option value="STAGING">Staging</option>
          <option value="TESTING">Testing</option>
          <option value="PRODUCTION">Production</option>
        </select>
        <span className="field-hint">{ENVIRONMENT_HINTS[type]}</span>
      </label>
      <label className="field"><span>Base URL</span>
        <input className="input" type="url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required maxLength={2048} />
        <span className="field-hint">The start of every address, without a page: tests add paths such as /login to it. The host must be one of: {connection.allowedHosts.join(', ')}</span>
      </label>
      {movesLiveProduction && (
        <label className="checkbox">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required />
          <span>Keep this production environment enabled at the new URL.</span>
        </label>
      )}
    </FormDialog>
  )
}

export function CredentialsDialog({ projectId, connection, environment, onClose, onDone }: DialogProps & { connection: Connection; environment: Environment }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  async function save() {
    await connectionsApi.setCredentials(projectId, connection.id, environment.id, { username, password })
    onDone('Test account stored.')
  }

  return (
    <FormDialog
      title={`${environment.hasCredentials ? 'Replace' : 'Add'} test account for ${environment.name}`}
      submitLabel="Store test account"
      onSubmit={save}
      onClose={onClose}
    >
      <p className="muted">Use a dedicated test account, not a personal one. It is encrypted, and you can't view it again after saving.</p>
      <label className="field"><span>Username or email</span>
        <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" required maxLength={255} />
        <span className="field-hint">What the test account signs in with on this site. Tests use it as {'{{account.username}}'}.</span>
      </label>
      <label className="field"><span>Password</span>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required maxLength={1024} />
        <span className="field-hint">The password of that test account. Tests use it as {'{{account.password}}'}.</span>
      </label>
    </FormDialog>
  )
}
