import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AiAnalysis } from '../../components/common/AiAnalysis'
import { ExportButtons } from '../../components/common/ExportButtons'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { listAddress } from '../../hooks/useFilters'
import { ApiError, performanceApi, testRunsApi } from '../../lib/apiClient'
import { saveFile } from '../../lib/saveFile'
import type { LoadStats, PerformanceRun, PerformanceRunResults } from '../../types/api'
import { LoadCharts } from './LoadCharts'
import {
  countUsers,
  describeOutcome,
  describePassMark,
  formatMs,
  formatNumber,
  isActive,
  LOAD_TYPES,
  RUN_STATUS,
  wasHeldBack,
} from './labels'
import { StartPerformanceDialog } from './StartPerformanceDialog'

const POLL_MS = 2000

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

/** A new run has its own ID and starts with a fresh page. */
export function PerformanceRunPage() {
  const { runId = '' } = useParams<{ runId: string }>()
  return <RunDetails key={runId} runId={runId} />
}

const StatsHead = ({ first }: { first: string }) => (
  <thead><tr><th>{first}</th><th>Requests/s</th><th>Failed</th><th>Half within</th><th>95% within</th><th>99% within</th><th>Pass mark</th></tr></thead>
)

function StatsCells({ stats }: { stats: LoadStats }) {
  return (
    <>
      <td>{formatNumber(stats.requestsPerSecond)}</td>
      <td>
        {stats.errorPercent}%
        {stats.failed > 0 && (
          <div className="table-subtext">{stats.failed} of {stats.requests}{stats.timeouts > 0 && `, ${stats.timeouts} without an answer`}</div>
        )}
      </td>
      <td>{formatMs(stats.p50Ms)}</td>
      <td>{formatMs(stats.p95Ms)}</td>
      <td>{formatMs(stats.p99Ms)}</td>
    </>
  )
}

const PassBadge = ({ passed }: { passed: boolean }) => (
  <StatusBadge tone={passed ? 'success' : 'danger'}>{passed ? 'Met' : 'Missed'}</StatusBadge>
)

function RunDetails({ runId }: { runId: string }) {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [loaded, setLoaded] = useState<{ run: PerformanceRun; details: PerformanceRunResults } | null>(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rerunning, setRerunning] = useState(false)

  useEffect(() => {
    let current = true
    // The run first: once it has ended, its results no longer change.
    performanceApi
      .get(runId)
      .then(async (run) => ({ run, details: await performanceApi.results(runId) }))
      .then((next) => {
        if (!current) return
        setLoaded(next)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the performance test.'))
      })
    return () => {
      current = false
    }
  }, [runId, version])

  const waiting = !!loaded && (isActive(loaded.run) || loaded.details.aiAnalysisJson?.status === 'QUEUED')
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [waiting])

  /** Reloads only after it worked, so a problem stays on the screen. */
  async function act(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setVersion((v) => v + 1)
    } catch (err) {
      setError(messageOf(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const back = <Link viewTransition className="button button--secondary" to={listAddress(`/projects/${projectId}/performance-runs`)}>All performance tests</Link>
  if (!loaded) {
    return (
      <section>
        <PageHeader icon="performance-runs" eyebrow="Performance" title="Performance test" description="" actions={back} />
        {error ? (
          <div className="alert alert--danger" role="alert">{error}</div>
        ) : (
          <Loading label="Loading performance test…" />
        )}
      </section>
    )
  }

  const { run, details } = loaded
  const { configJson: config } = run
  const { resultsJson: results, aiAnalysisJson: analysis, evidence } = details
  const active = isActive(run)
  const badge = RUN_STATUS[run.status]
  const plannedSeconds = config.rampUpSeconds + config.durationSeconds
  const elapsed = results?.timeline.at(-1)?.second ?? 0
  const canExplain = run.status === 'PASSED' || run.status === 'FAILED'

  return (
    <section>
      <PageHeader
        icon="performance-runs"
        eyebrow="Performance"
        title={`${LOAD_TYPES[run.type].label} test of ${config.environmentName}`}
        description={`Up to ${countUsers(config.virtualUsers)}, started ${new Date(run.createdAt).toLocaleString()}`}
        actions={
          <div className="row-actions">
            {back}
            {!active && results && <ExportButtons name="performance-test" loadCsv={() => performanceApi.loadCsv(runId)} onError={setError} />}
            {active ? (
              <button className="button button--danger" disabled={busy} onClick={() => void act(() => performanceApi.cancel(runId))}>Stop the test</button>
            ) : (
              <button className="button" onClick={() => setRerunning(true)}>Run again</button>
            )}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <div className="stack">
        <article className="card stack">
          <div className="card-heading">
            <h2 className="card__title">Result</h2>
            <StatusBadge tone={badge.tone} live={active}>{badge.label}</StatusBadge>
          </div>
          {active && (
            <div>
              <p className="muted" role="status">
                {run.status === 'QUEUED' ? 'Waiting for the worker. Another test may be ahead of this one.' : `About ${plannedSeconds} seconds in total.`}
              </p>
              <progress className="progress" max={plannedSeconds} value={Math.min(elapsed, plannedSeconds)} aria-label="Time passed" />
            </div>
          )}
          {run.errorSummary && <div className="alert alert--danger" role="alert">{run.errorSummary}</div>}
          {!active && run.status !== 'ERROR' && results && <p className="prose">{describeOutcome(config, results)}</p>}
          {results?.stoppedEarly && <p className="muted">Ended early: {results.stoppedEarly}</p>}
          {!active && results && wasHeldBack(config, results) && (
            <p className="muted">
              The limit of {config.requestsPerSecond} requests per second was reached. From there on, more users did not mean more load.
            </p>
          )}
          {results && (
            <dl className="detail-list detail-list--columns figures">
              <div><dt>95% of requests within</dt><dd>{formatMs(results.totals.p95Ms)}</dd></div>
              <div><dt>Failed</dt><dd>{results.totals.errorPercent}%</dd></div>
              <div><dt>Requests per second</dt><dd>{formatNumber(results.totals.requestsPerSecond)}</dd></div>
              <div><dt>Requests</dt><dd>{formatNumber(results.totals.requests)}</dd></div>
            </dl>
          )}
          <p className="field-hint">
            Pass mark: {describePassMark(config)}. {results && 'These numbers describe this test only. They do not promise how the application behaves in production.'}
          </p>
        </article>

        {results && results.timeline.length > 0 && (
          <article className="card">
            <h2 className="card__title">Over time</h2>
            <LoadCharts timeline={results.timeline} p95Ms={config.thresholds.p95Ms} plannedSeconds={active ? plannedSeconds : null} />
          </article>
        )}

        {!!results?.steps.length && (
          <article className="card">
            <h2 className="card__title">By load</h2>
            <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="data-table">
                <StatsHead first="Users" />
                <tbody>
                  {results.steps.map((step) => (
                    <tr key={step.fromSecond}>
                      <td>{step.users}<div className="table-subtext">Second {step.fromSecond} to {step.toSecond}</div></td>
                      <StatsCells stats={step} />
                      <td><PassBadge passed={step.passed} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        )}

        {!!results?.endpoints.length && (
          <article className="card">
            <h2 className="card__title">By endpoint</h2>
            <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="data-table">
                <StatsHead first="Endpoint" />
                <tbody>
                  {results.endpoints.map((endpoint) => (
                    <tr key={`${endpoint.method} ${endpoint.path}`}>
                      <td className="endpoint-path">{endpoint.method} {endpoint.path}</td>
                      <StatsCells stats={endpoint} />
                      <td><PassBadge passed={endpoint.steps.every(({ passed }) => passed)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        )}

        {canExplain && (
          <article className={`card stack${analysis ? '' : ' no-print'}`}>
            <h2 className="card__title">AI explanation</h2>
            {analysis && <AiAnalysis analysis={analysis} />}
            {analysis?.status !== 'QUEUED' && (
              <div>
                <button className="button button--secondary button--sm" disabled={busy} onClick={() => void act(() => performanceApi.explain(runId))}>
                  {analysis ? 'Ask again' : 'Explain with AI'}
                </button>
              </div>
            )}
          </article>
        )}

        <article className="card stack">
          <h2 className="card__title">Settings</h2>
          <dl className="detail-list detail-list--columns">
            <div><dt>Address</dt><dd className="endpoint-path">{run.baseUrl}</dd></div>
            <div><dt>Duration</dt><dd>{config.durationSeconds} s{config.rampUpSeconds > 0 && `, after ${config.rampUpSeconds} s of ramp-up`}</dd></div>
            <div><dt>Most requests per second</dt><dd>{config.requestsPerSecond}</dd></div>
            <div><dt>Pause after each answer</dt><dd>{formatMs(config.thinkTimeMs)}</dd></div>
            {config.requestsPerUser && <div><dt>Requests per user</dt><dd>{config.requestsPerUser}</dd></div>}
            {results && (
              <div>
                <dt>Load generator</dt>
                <dd>k6 {results.generator.version} with {results.generator.cpus} CPUs and {results.generator.memoryMb} MB</dd>
              </div>
            )}
          </dl>
          <div>
            <h3 className="list-title">Requests of each user</h3>
            <ol className="step-list">
              {config.requests.map((request, index) => <li key={index} className="endpoint-path">{request.method} {request.url}</li>)}
            </ol>
            {config.signIn && <p className="field-hint">Signed in once with the test account through {config.signIn.url}.</p>}
          </div>
          {evidence.map(({ id }) => (
            <div key={id}>
              <button
                className="button button--secondary button--sm"
                disabled={busy}
                onClick={() => void act(async () => saveFile(await testRunsApi.loadEvidence(id), 'k6-metrics.json.gz'))}
              >
                Download k6 output
              </button>
            </div>
          ))}
        </article>
      </div>

      {rerunning && <StartPerformanceDialog projectId={projectId} previous={run} onClose={() => setRerunning(false)} />}
    </section>
  )
}
