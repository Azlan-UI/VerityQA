import { useEffect } from 'react'
import { Loading } from '../../components/common/Loading'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLoad } from '../../hooks/useLoad'
import { adminApi } from '../../lib/apiClient'
import type { AdminSummary, SystemStatus } from '../../types/api'

const POLL_MS = 10_000
const SLOWEST = 10

const RUN_KINDS = { DISCOVERY: 'Discovery', PLANNING: 'AI planning', TEST: 'Test runs', PERFORMANCE: 'Performance tests' }

const QUEUES: Record<string, string> = {
  discovery: 'Discovery',
  planning: 'AI planning',
  'test-runs': 'Test runs',
  'performance-runs': 'Performance tests',
  'failure-analysis': 'AI explanations',
}

export function AdminOverviewPage() {
  const system = useLoad(adminApi.system)
  const summary = useLoad(adminApi.summary)

  const { reload: reloadSystem } = system
  const { reload: reloadSummary } = summary
  useEffect(() => {
    const timer = setInterval(() => {
      reloadSystem()
      reloadSummary()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [reloadSystem, reloadSummary])

  const error = system.error ?? summary.error
  return (
    <div className="stack">
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!error && (!system.data || !summary.data) && (
        <Loading label="Checking the system..." />
      )}
      {system.data && <Services status={system.data} />}
      {summary.data && <Counts summary={summary.data} />}
    </div>
  )
}

function Services({ status: { checkedAt, database, redis, worker, ai, queues, latency } }: { status: SystemStatus }) {
  const services = [
    { name: 'Database', ready: database.ready, help: 'PostgreSQL does not answer.' },
    { name: 'Job queue', ready: redis.ready, help: 'Redis does not answer, so nothing can be started.' },
    {
      name: 'Worker',
      ready: worker.ready,
      help: worker.ready === null ? 'Not known while Redis does not answer.' : 'Jobs wait until the worker process is started.',
    },
    { name: `AI model (${ai.model})`, ready: ai.ready, help: `${ai.problem ?? ''} Everything except AI drafts and explanations still works.` },
  ]
  return (
    <>
      <article className="card">
        <div className="card-heading">
          <h2 className="card__title">Services</h2>
          <span className="muted">Checked {new Date(checkedAt).toLocaleTimeString()}</span>
        </div>
        <dl className="detail-list detail-list--columns">
          {services.map(({ name, ready, help }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <StatusBadge tone={ready === null ? 'neutral' : ready ? 'success' : 'danger'}>
                  {ready === null ? 'Unknown' : ready ? 'Running' : 'Not running'}
                </StatusBadge>
                {!ready && <div className="table-subtext">{help}</div>}
              </dd>
            </div>
          ))}
        </dl>
      </article>
      {queues.length > 0 && (
        <article className="card">
          <h2 className="card__title">Jobs</h2>
          <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="data-table">
              <thead><tr><th>Queue</th><th>Waiting</th><th>Running</th><th>Worker</th></tr></thead>
              <tbody>
                {queues.map(({ name, waiting, active, hasWorker }) => (
                  <tr key={name}>
                    <td>{QUEUES[name] ?? name}</td>
                    <td>{waiting}</td>
                    <td>{active}</td>
                    <td>{hasWorker ? 'Connected' : 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}
      {latency && latency.length > 0 && (
        <article className="card">
          <h2 className="card__title">Response times</h2>
          <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="data-table">
              <thead><tr><th>Endpoint</th><th>95% answered within</th><th>Requests</th><th>Errors</th></tr></thead>
              <tbody>
                {latency.slice(0, SLOWEST).map(({ route, requests, errors, p95Ms }) => (
                  <tr key={route}>
                    <td className="endpoint-path">{route}</td>
                    <td>{p95Ms === null ? 'More than 30 s' : `${p95Ms} ms`}</td>
                    <td>{requests}</td>
                    <td>{errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">The slowest endpoints of VerityQA itself, in this hour and the one before.</p>
        </article>
      )}
    </>
  )
}

function Counts({ summary: { users, projects, runs } }: { summary: AdminSummary }) {
  return (
    <>
      <article className="card">
        <h2 className="card__title">Accounts and projects</h2>
        <dl className="detail-list detail-list--columns figures">
          <div><dt>Active users</dt><dd>{users.active}</dd></div>
          <div><dt>Disabled users</dt><dd>{users.disabled}</dd></div>
          <div><dt>Active projects</dt><dd>{projects.active}</dd></div>
          <div><dt>Archived projects</dt><dd>{projects.archived}</dd></div>
        </dl>
      </article>
      <article className="card">
        <h2 className="card__title">Runs</h2>
        <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="data-table">
            <thead><tr><th>Kind</th><th>Total</th><th>Last 7 days</th><th>Active now</th><th>Technical problems, 24 hours</th></tr></thead>
            <tbody>
              {runs.map(({ kind, total, lastWeek, active, problemsLastDay }) => (
                <tr key={kind}>
                  <td>{RUN_KINDS[kind]}</td>
                  <td>{total}</td>
                  <td>{lastWeek}</td>
                  <td>{active}</td>
                  <td>{problemsLastDay}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">A technical problem means that a run could not be carried out. Failed tests do not count.</p>
      </article>
    </>
  )
}
