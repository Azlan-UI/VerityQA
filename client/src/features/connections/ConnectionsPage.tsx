import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { Toast } from '../../components/common/Toast'
import { useFilters } from '../../hooks/useFilters'
import { ApiError, connectionsApi, projectsApi } from '../../lib/apiClient'
import type { Connection, Environment, PaginatedConnections } from '../../types/api'
import { ConnectionDialog, CredentialsDialog, EnvironmentDialog } from './ConnectionDialogs'
import { OwnershipDialog } from './OwnershipDialog'

const PAGE_SIZE = 10
const NO_FILTERS = { page: 1 }
const KIND_LABELS = { WEBSITE: 'Website', API: 'API', BOTH: 'Website and API' }
const TYPE_LABELS = { DEVELOPMENT: 'Development', STAGING: 'Staging', TESTING: 'Testing', PRODUCTION: 'Production' }

type OpenDialog =
  | { kind: 'connection'; connection?: Connection }
  | { kind: 'environment'; connection: Connection; environment?: Environment }
  | { kind: 'credentials'; connection: Connection; environment: Environment }
  | { kind: 'ownership'; environment: Environment }
  | { kind: 'confirm'; title: string; text: string; label: string; notice: string; run: () => Promise<unknown> }

export function ConnectionsPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [projectName, setProjectName] = useState('')
  const [data, setData] = useState<PaginatedConnections | null>(null)
  const [{ page }, filter] = useFilters(NO_FILTERS)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<OpenDialog | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), connectionsApi.list(projectId, { page, limit: PAGE_SIZE })])
      .then(([project, connections]) => {
        if (!current) return
        setProjectName(project.name)
        setData(connections)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load connections.')
      })
    return () => {
      current = false
    }
  }, [projectId, page, version])

  function done(message: string) {
    setDialog(null)
    setNotice(message)
    setVersion((v) => v + 1)
  }

  async function enable(connection: Connection, environment: Environment) {
    setNotice(null)
    try {
      await connectionsApi.updateEnvironment(projectId, connection.id, environment.id, { status: 'ENABLED' })
      done(`${environment.name} enabled.`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to enable the environment.')
    }
  }

  async function restore(connection: Connection) {
    setNotice(null)
    try {
      await connectionsApi.update(projectId, connection.id, { status: 'ACTIVE' })
      done('Connection restored.')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to restore the connection.')
    }
  }

  function onToggle(connection: Connection, environment: Environment) {
    if (environment.status === 'ENABLED') {
      setDialog({
        kind: 'confirm',
        title: 'Disable environment',
        text: `Disable "${environment.name}"? VerityQA won't run tests against it until you enable it again.`,
        label: 'Disable',
        notice: `${environment.name} disabled.`,
        run: () => connectionsApi.updateEnvironment(projectId, connection.id, environment.id, { status: 'DISABLED' }),
      })
    } else if (environment.type === 'PRODUCTION') {
      setDialog({
        kind: 'confirm',
        title: 'Enable production environment',
        text: `Enable "${environment.name}" at ${environment.baseUrl}? Tests will run against your live application and its real users.`,
        label: 'Enable production',
        notice: `${environment.name} enabled.`,
        run: () =>
          connectionsApi.updateEnvironment(projectId, connection.id, environment.id, {
            status: 'ENABLED',
            confirmProduction: true,
          }),
      })
    } else {
      void enable(connection, environment)
    }
  }

  const close = () => setDialog(null)
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const newConnection = () => setDialog({ kind: 'connection' })

  return (
    <section>
      <PageHeader
        icon="connections"
        eyebrow={projectName || 'Project'}
        title="Connections"
        description="The websites and APIs this project tests. For an unrelated website, create another project, so that its tests and results stay separate."
        actions={
          <div className="row-actions">
            {data && <button className="button" onClick={newConnection}>New connection</button>}
          </div>
        }
      />
      <Toast text={notice} onClose={() => setNotice(null)} />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      {!data && !error && (
        <Loading label="Loading connections…" shape="cards" />
      )}

      {data?.total === 0 && (
        <div className="card empty-state">
          <h2 className="card__title">No connections yet</h2>
          <p className="muted">Connect a website or API you're authorized to test.</p>
          <button className="button" onClick={newConnection}>Create connection</button>
        </div>
      )}

      <div className="stack">
        {data?.items.map((connection) => {
          const archived = connection.status === 'ARCHIVED'
          return (
            <article className="card" key={connection.id}>
              <div className="card-heading">
                <h2 className="card__title">{connection.name}</h2>
                <StatusBadge tone={archived ? 'neutral' : 'success'}>{archived ? 'Archived' : 'Active'}</StatusBadge>
              </div>
              <p className="muted">{KIND_LABELS[connection.kind]} · Allowed hosts: {connection.allowedHosts.join(', ')}</p>

              {connection.environments.length === 0 ? (
                <p className="muted">No environments yet. Add one to give VerityQA a URL to test.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>Environment</th><th>Status</th><th>Ownership</th><th>Test account</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                      {connection.environments.map((environment) => {
                        const enabled = environment.status === 'ENABLED'
                        return (
                          <tr key={environment.id}>
                            <td>
                              <strong>{environment.name}</strong>
                              <div className="table-subtext">{TYPE_LABELS[environment.type]} · {environment.baseUrl}</div>
                            </td>
                            <td><StatusBadge tone={enabled ? 'success' : 'neutral'}>{enabled ? 'Enabled' : 'Disabled'}</StatusBadge></td>
                            <td>{environment.verificationStatus === 'VERIFIED' ? 'Verified' : 'Not verified'}</td>
                            <td>{environment.hasCredentials ? 'Stored' : 'None'}</td>
                            <td>
                              {!archived && (
                                <div className="row-actions">
                                  <button className="button button--secondary button--sm" onClick={() => setDialog({ kind: 'environment', connection, environment })}>Edit</button>
                                  <button className="button button--secondary button--sm" onClick={() => onToggle(connection, environment)}>{enabled ? 'Disable' : 'Enable'}</button>
                                  <button className="button button--secondary button--sm" onClick={() => setDialog({ kind: 'credentials', connection, environment })}>{environment.hasCredentials ? 'Replace account' : 'Add account'}</button>
                                  <button className="button button--secondary button--sm" onClick={() => setDialog({ kind: 'ownership', environment })}>{environment.verificationStatus === 'VERIFIED' ? 'Check ownership' : 'Verify ownership'}</button>
                                  {environment.hasCredentials && (
                                    <button
                                      className="button button--danger button--sm"
                                      onClick={() =>
                                        setDialog({
                                          kind: 'confirm',
                                          title: 'Remove test account',
                                          text: `Remove the stored test account from "${environment.name}"?`,
                                          label: 'Remove account',
                                          notice: 'Test account removed.',
                                          run: () => connectionsApi.removeCredentials(projectId, connection.id, environment.id),
                                        })
                                      }
                                    >
                                      Remove account
                                    </button>
                                  )}
                                  <button
                                    className="button button--danger button--sm"
                                    onClick={() =>
                                      setDialog({
                                        kind: 'confirm',
                                        title: 'Delete environment',
                                        text: `Delete "${environment.name}" and its stored test account? This can't be undone.`,
                                        label: 'Delete environment',
                                        notice: 'Environment deleted.',
                                        run: () => connectionsApi.removeEnvironment(projectId, connection.id, environment.id),
                                      })
                                    }
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="row-actions card-footer">
                {archived ? (
                  <button className="button button--secondary button--sm" onClick={() => void restore(connection)}>Restore connection</button>
                ) : (
                  <>
                    <button className="button button--sm" onClick={() => setDialog({ kind: 'environment', connection })}>Add environment</button>
                    <button className="button button--secondary button--sm" onClick={() => setDialog({ kind: 'connection', connection })}>Edit connection</button>
                    <button
                      className="button button--danger button--sm"
                      onClick={() =>
                        setDialog({
                          kind: 'confirm',
                          title: 'Archive connection',
                          text: `Archive "${connection.name}"? Its environments can't be changed until you restore it.`,
                          label: 'Archive connection',
                          notice: 'Connection archived.',
                          run: () => connectionsApi.archive(projectId, connection.id),
                        })
                      }
                    >
                      Archive
                    </button>
                  </>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {data && totalPages > 1 && (
        <div className="pagination">
          <span className="muted">Page {page} of {totalPages} · {data.total} total</span>
          <div className="row-actions">
            <button className="button button--secondary button--sm" disabled={page <= 1} onClick={() => filter({ page: page - 1 })}>Previous</button>
            <button className="button button--secondary button--sm" disabled={page >= totalPages} onClick={() => filter({ page: page + 1 })}>Next</button>
          </div>
        </div>
      )}

      {dialog?.kind === 'connection' && (
        <ConnectionDialog projectId={projectId} connection={dialog.connection} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'environment' && (
        <EnvironmentDialog projectId={projectId} connection={dialog.connection} environment={dialog.environment} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'credentials' && (
        <CredentialsDialog projectId={projectId} connection={dialog.connection} environment={dialog.environment} onClose={close} onDone={done} />
      )}
      {dialog?.kind === 'ownership' && <OwnershipDialog environment={dialog.environment} onClose={close} onDone={done} />}
      {dialog?.kind === 'confirm' && (
        <FormDialog
          title={dialog.title}
          submitLabel={dialog.label}
          danger
          onClose={close}
          onSubmit={async () => {
            await dialog.run()
            done(dialog.notice)
          }}
        >
          <p className="muted">{dialog.text}</p>
        </FormDialog>
      )}
    </section>
  )
}
