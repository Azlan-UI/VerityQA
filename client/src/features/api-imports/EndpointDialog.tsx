import { useEffect, useRef, useState } from 'react'
import { ApiError, apiImportsApi } from '../../lib/apiClient'
import type { ApiEndpoint, ApiEndpointDetails } from '../../types/api'

interface EndpointDialogProps {
  endpoint: ApiEndpoint
  connectionName: string
  onClose: () => void
}

function Sample({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null
  return (
    <details>
      <summary>{label}</summary>
      <pre className="code-block">{JSON.stringify(value, null, 2)}</pre>
    </details>
  )
}

export function EndpointDialog({ endpoint, connectionName, onClose }: EndpointDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [details, setDetails] = useState<ApiEndpointDetails | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  useEffect(() => {
    let current = true
    apiImportsApi
      .get(endpoint.projectId, endpoint.id)
      .then((result) => {
        if (current) setDetails(result)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load the endpoint.')
      })
    return () => {
      current = false
    }
  }, [endpoint])

  const body = details?.requestSchemaJson

  return (
    <dialog
      ref={ref}
      className="dialog card modal"
      aria-labelledby="endpoint-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <h2 className="card__title endpoint-path" id="endpoint-title">{endpoint.method} {endpoint.path}</h2>
      <p className="muted">{endpoint.summary ?? 'No description'}</p>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!details && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading endpoint...</span></div>
      )}
      {details && (
        <div className="stack">
          <dl className="detail-list">
            <div><dt>Connection</dt><dd>{connectionName}</dd></div>
            <div><dt>Authentication</dt><dd>{details.authType ?? 'None declared'}</dd></div>
            {details.hasScripts && (
              <div><dt>Scripts</dt><dd>This Postman request has scripts. They haven't been run.</dd></div>
            )}
          </dl>
          <section>
            <h3>Parameters</h3>
            {details.parametersJson.length === 0 ? (
              <p className="muted">None</p>
            ) : (
              <ul className="plain-list">
                {details.parametersJson.map((parameter) => (
                  <li key={`${parameter.in}:${parameter.name}`}>
                    <strong>{parameter.name}</strong>{' '}
                    <span className="muted">{parameter.in}{parameter.required ? ', required' : ''}</span>
                    {parameter.description && <div className="table-subtext">{parameter.description}</div>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3>Request body</h3>
            {body ? (
              <>
                <p className="muted">{body.contentType ?? 'Unknown type'}{body.required ? ', required' : ''}</p>
                <Sample label="Schema" value={body.schema} />
                <Sample label="Example" value={body.example} />
              </>
            ) : (
              <p className="muted">None</p>
            )}
          </section>
          <section>
            <h3>Responses</h3>
            {details.responseExamplesJson.length === 0 ? (
              <p className="muted">None documented</p>
            ) : (
              <ul className="plain-list">
                {details.responseExamplesJson.map((response, index) => (
                  <li key={index}>
                    <strong>{response.status}</strong> <span className="muted">{response.description}</span>
                    <Sample label="Schema" value={response.schema} />
                    <Sample label="Example" value={response.example} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="button button--secondary" onClick={onClose}>Close</button>
      </div>
    </dialog>
  )
}
