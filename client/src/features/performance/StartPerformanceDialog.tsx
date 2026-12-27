import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { ApiError, apiImportsApi, connectionsApi, performanceApi } from '../../lib/apiClient'
import type {
  ApiEndpoint,
  ApiEndpointDetails,
  Connection,
  Environment,
  HttpMethod,
  PerformanceRun,
  PerformanceType,
} from '../../types/api'
import { LOAD_TYPES } from './labels'

const MAX_REQUESTS = 10
const MAX_SECONDS = 300
const MAX_SOAK_SECONDS = 900
const SIGN_IN_BODY = '{"email": "{{account.username}}", "password": "{{account.password}}"}'

interface RequestRow {
  key: string
  endpointId: string
  method: HttpMethod
  path: string
  url: string
  body: string
}

interface StartPerformanceDialogProps {
  projectId: string
  /** Starts with the settings of this run. */
  previous?: PerformanceRun
  onClose: () => void
}

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

function toRow({ id, method, path, parametersJson, requestSchemaJson }: ApiEndpointDetails): RequestRow {
  const query = parametersJson.filter((parameter) => parameter.in === 'query' && parameter.required).map(({ name }) => `${encodeURIComponent(name)}=`)
  const example = requestSchemaJson?.example
  const body = typeof example === 'string' ? example : example === undefined ? '' : JSON.stringify(example, null, 2)
  return {
    key: crypto.randomUUID(),
    endpointId: id,
    method,
    path,
    url: path + (query.length > 0 ? `?${query.join('&')}` : ''),
    body: method === 'GET' ? '' : body,
  }
}

const toPayload = ({ endpointId, url, body }: RequestRow) => ({ endpointId, url, ...(body.trim() && { body }) })

const fromRequest = (request: PerformanceRun['configJson']['requests'][number]): RequestRow => ({
  ...request,
  key: crypto.randomUUID(),
  body: request.body ?? '',
})

export function StartPerformanceDialog({ projectId, previous, onClose }: StartPerformanceDialogProps) {
  const navigate = useNavigate()
  const config = previous?.configJson
  const [targets, setTargets] = useState<{ connection: Connection; environment: Environment }[] | null>(null)
  const [environmentId, setEnvironmentId] = useState(previous?.environmentId ?? '')
  const [endpoints, setEndpoints] = useState<{ connectionId: string; items: ApiEndpoint[]; total: number } | null>(null)
  const [search, setSearch] = useState('')
  const [type, setType] = useState<PerformanceType>(previous?.type ?? 'LOAD')
  // Text, so a field can be empty while someone types.
  const [numbers, setNumbers] = useState({
    virtualUsers: String(config?.virtualUsers ?? 10),
    durationSeconds: String(config?.durationSeconds ?? LOAD_TYPES.LOAD.seconds),
    rampUpSeconds: String(config?.rampUpSeconds ?? 0),
    requestsPerSecond: String(config?.requestsPerSecond ?? 50),
    thinkTimeMs: String(config?.thinkTimeMs ?? 1000),
    requestsPerUser: String(config?.requestsPerUser ?? ''),
    p95Ms: String(config?.thresholds.p95Ms ?? 1000),
    maxErrorPercent: String(config?.thresholds.maxErrorPercent ?? 1),
  })
  const [requests, setRequests] = useState<RequestRow[]>(() => config?.requests.map(fromRequest) ?? [])
  const [signIn, setSignIn] = useState<RequestRow | null>(() => (config?.signIn ? fromRequest(config.signIn) : null))
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    connectionsApi
      .list(projectId, { page: 1, limit: 100 })
      .then(({ items }) => {
        if (!current) return
        setTargets(
          items
            .filter(({ status }) => status === 'ACTIVE')
            .flatMap((connection) =>
              connection.environments
                .filter(({ status }) => status === 'ENABLED')
                .map((environment) => ({ connection, environment })),
            ),
        )
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the environments.'))
      })
    return () => {
      current = false
    }
  }, [projectId])

  const isVerified = ({ environment }: { environment: Environment }) => environment.verificationStatus === 'VERIFIED'
  const target =
    targets?.find(({ environment }) => environment.id === environmentId) ?? targets?.find(isVerified) ?? targets?.[0]
  const connectionId = target?.connection.id
  const isProduction = target?.environment.type === 'PRODUCTION'
  const hasAccount = !!target?.environment.hasCredentials
  const limitsRequests = type === 'LOAD' || type === 'SOAK'

  useEffect(() => {
    if (!connectionId) return
    let current = true
    apiImportsApi
      .list(projectId, { search: search.trim(), method: '', connectionId, page: 1, limit: 100 })
      .then(({ items, total }) => {
        if (current) setEndpoints({ connectionId, items, total })
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the endpoints.'))
      })
    return () => {
      current = false
    }
  }, [projectId, connectionId, search])

  const choices = endpoints?.connectionId === connectionId ? endpoints : null

  function chooseEnvironment(id: string) {
    const next = targets?.find(({ environment }) => environment.id === id)
    if (next?.connection.id !== connectionId) {
      setRequests([])
      setSignIn(null)
      setSearch('')
    }
    setEnvironmentId(id)
    setConfirmed(false)
  }

  function chooseType(next: PerformanceType) {
    setType(next)
    setNumbers({ ...numbers, durationSeconds: String(LOAD_TYPES[next].seconds) })
  }

  async function pick(endpointId: string, onPicked: (row: RequestRow) => void) {
    if (!endpointId) return
    try {
      onPicked(toRow(await apiImportsApi.get(projectId, endpointId)))
      setError(null)
    } catch (err) {
      setError(messageOf(err, 'Failed to load the endpoint.'))
    }
  }

  async function start() {
    if (!target) throw new ApiError('Add and enable an environment first.')
    if (!isVerified(target)) throw new ApiError('Verify the ownership of this environment first.')
    if (requests.length === 0) throw new ApiError('Add at least one endpoint.')
    const { p95Ms, maxErrorPercent, requestsPerUser, ...load } = numbers
    const { id } = await performanceApi.start(projectId, {
      connectionId: target.connection.id,
      environmentId: target.environment.id,
      type,
      virtualUsers: Number(load.virtualUsers),
      durationSeconds: Number(load.durationSeconds),
      rampUpSeconds: type === 'SPIKE' ? 0 : Number(load.rampUpSeconds),
      requestsPerSecond: Number(load.requestsPerSecond),
      thinkTimeMs: Number(load.thinkTimeMs),
      ...(limitsRequests && requestsPerUser && { requestsPerUser: Number(requestsPerUser) }),
      thresholds: { p95Ms: Number(p95Ms), maxErrorPercent: Number(maxErrorPercent) },
      requests: requests.map(toPayload),
      ...(hasAccount && signIn && { signIn: toPayload(signIn) }),
      ...(isProduction && { confirmProduction: confirmed }),
    })
    onClose()
    void navigate(`/projects/${projectId}/performance-runs/${id}`, { viewTransition: true })
  }

  const numberField = (name: keyof typeof numbers, label: string, min: number, max: number, hint: string, optional = false) => (
    <label className="field"><span>{label}</span>
      <input
        className="input"
        type="number"
        required={!optional}
        min={min}
        max={max}
        step={name === 'maxErrorPercent' ? 0.1 : 1}
        value={numbers[name]}
        onChange={(e) => setNumbers({ ...numbers, [name]: e.target.value })}
      />
      <span className="field-hint">{hint}</span>
    </label>
  )

  const requestFields = (row: RequestRow, onChange: (row: RequestRow) => void, onRemove: () => void) => (
    <div className="request-row" key={row.key}>
      <div className="card-heading">
        <span className="endpoint-path">{row.method} {row.path}</span>
        <button type="button" className="button button--secondary button--sm" aria-label={`Remove ${row.method} ${row.path}`} onClick={onRemove}>Remove</button>
      </div>
      <label className="field"><span>Address, with a value for every {'{…}'}</span>
        <input className="input endpoint-path" required maxLength={1000} value={row.url} onChange={(e) => onChange({ ...row, url: e.target.value })} />
        <span className="field-hint">Replace each part in braces with a real value, such as /products/5.</span>
      </label>
      {row.method !== 'GET' && (
        <label className="field"><span>Body (JSON)</span>
          <textarea className="input endpoint-path" rows={3} maxLength={5000} value={row.body} onChange={(e) => onChange({ ...row, body: e.target.value })} />
          <span className="field-hint">The data to send with every request. Leave it empty if the endpoint needs none.</span>
        </label>
      )}
    </div>
  )

  const endpointOptions = (items: ApiEndpoint[]) =>
    items.map(({ id, method, path }) => <option key={id} value={id}>{method} {path}</option>)

  return (
    <FormDialog title="New performance test" submitLabel="Start test" wide onSubmit={start} onClose={onClose}>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {targets?.length === 0 ? (
        <p className="muted">No environment is enabled. Add one under Connections first.</p>
      ) : (
        <label className="field"><span>Environment</span>
          <select className="input" required disabled={!targets} value={target?.environment.id ?? ''} onChange={(e) => chooseEnvironment(e.target.value)}>
            {!targets && <option value="">Loading…</option>}
            {targets?.map(({ connection, environment }) => (
              <option key={environment.id} value={environment.id}>
                {connection.name}: {environment.name} ({environment.baseUrl}){isVerified({ environment }) ? '' : ', not verified'}
              </option>
            ))}
          </select>
          <span className="field-hint">The site that receives the load. You must have verified that you control it.</span>
        </label>
      )}
      {target && !isVerified(target) && (
        <div className="alert" role="status">
          A performance test needs proof that you control this site. <Link viewTransition to={`/projects/${projectId}/connections`}>Verify it under Connections</Link>.
        </div>
      )}

      <label className="field"><span>Kind of test</span>
        <select className="input" value={type} onChange={(e) => chooseType(e.target.value as PerformanceType)}>
          {Object.entries(LOAD_TYPES).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <span className="field-hint">{LOAD_TYPES[type].meaning}</span>
      </label>
      <div className="form-row">
        {numberField('virtualUsers', 'Users (up to 50)', 1, 50, 'How many people use the site at the same time. Start with 10.')}
        {numberField('durationSeconds', 'Duration in seconds', type === 'SPIKE' ? 30 : 10, type === 'SOAK' ? MAX_SOAK_SECONDS : MAX_SECONDS, 'How long the test runs. 60 is one minute.')}
        {type !== 'SPIKE' && numberField('rampUpSeconds', 'Ramp-up in seconds', 0, type === 'SOAK' ? MAX_SOAK_SECONDS : MAX_SECONDS, 'Time until all users are active. 0 starts them all at once.')}
      </div>

      <fieldset className="row-list">
        <legend>Pass mark</legend>
        <div className="form-row">
          {numberField('p95Ms', '95% of requests within (ms)', 1, 10_000, 'The slowest speed you accept. 1000 ms is one second.')}
          {numberField('maxErrorPercent', 'Failed requests, at most (%)', 0.1, 100, 'The share of errors you accept. 1 means 1 in 100.')}
        </div>
      </fieldset>

      <fieldset className="row-list">
        <legend>Endpoints that every user calls, in this order</legend>
        {requests.map((row) =>
          requestFields(
            row,
            (next) => setRequests(requests.map((item) => (item.key === next.key ? next : item))),
            () => setRequests(requests.filter((item) => item.key !== row.key)),
          ),
        )}
        {choices?.total === 0 && !search && (
          <p className="muted">This connection has no endpoints yet. <Link viewTransition to={`/projects/${projectId}/api-endpoints`}>Import them first</Link>.</p>
        )}
        {choices && (choices.total > 100 || search) && (
          <input className="input" type="search" aria-label="Search endpoints" placeholder="Search endpoints" value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
        {choices && choices.items.length > 0 && requests.length < MAX_REQUESTS && (
          <select
            className="input"
            aria-label="Add an endpoint"
            value=""
            onChange={(e) => void pick(e.target.value, (row) => setRequests((rows) => [...rows, row]))}
          >
            <option value="">Add an endpoint…</option>
            {endpointOptions(choices.items)}
          </select>
        )}
        {requests.some(({ method }) => method !== 'GET') && (
          <div className="alert" role="status">
            Requests other than GET can change data, and this test repeats them many times. Use an environment with test data.
          </div>
        )}
      </fieldset>

      {hasAccount && (
        <fieldset className="row-list">
          <legend>Sign in once with the stored test account (optional)</legend>
          {signIn
            ? requestFields(signIn, setSignIn, () => setSignIn(null))
            : choices && (
                <select
                  className="input"
                  aria-label="Sign-in endpoint"
                  value=""
                  onChange={(e) => void pick(e.target.value, (row) => setSignIn({ ...row, body: SIGN_IN_BODY }))}
                >
                  <option value="">Do not sign in</option>
                  {endpointOptions(choices.items.filter(({ method }) => method === 'POST'))}
                </select>
              )}
          {signIn && <span className="field-hint">Keep the {'{{account.…}}'} placeholders. The account is filled in only while the test runs.</span>}
        </fieldset>
      )}

      <details>
        <summary>More settings</summary>
        <div className="form-row choice-groups">
          {numberField('requestsPerSecond', 'Requests per second, at most', 1, 50, 'A safety limit for all users together.')}
          {numberField('thinkTimeMs', 'Pause after each answer (ms)', 0, 60_000, 'How long a user reads before the next request.')}
          {limitsRequests && numberField('requestsPerUser', 'Requests per user (empty: no limit)', 1, 10_000, 'Each user stops after this many.', true)}
        </div>
      </details>

      {isProduction && (
        <label className="checkbox">
          <input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>This is a production site. I understand that this load can slow it down for real users.</span>
        </label>
      )}
      <p className="muted">
        Sends real load, at most 50 requests per second. A test may take {type === 'SOAK' ? 15 : 5} minutes, ramp-up included, and one runs at a time.
      </p>
    </FormDialog>
  )
}
