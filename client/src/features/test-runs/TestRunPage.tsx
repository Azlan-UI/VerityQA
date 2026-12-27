import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ExportButtons } from '../../components/common/ExportButtons'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { PassRing } from '../../components/visuals/PassRing'
import { listAddress } from '../../hooks/useFilters'
import { ApiError, DATA_CHANGED, testRunsApi } from '../../lib/apiClient'
import type { StartedTestRun, TestResult, TestRun } from '../../types/api'
import { countTests, formatDuration, isActive, RUN_STATUS, summarize } from './labels'
import { ResultCard } from './ResultCard'
import { StartRunDialog } from './StartRunDialog'

const POLL_MS = 1500

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

/** A new run has its own ID and starts with a fresh page. */
export function TestRunPage() {
  const { runId = '' } = useParams<{ runId: string }>()
  return <RunDetails key={runId} runId={runId} />
}

function RunDetails({ runId }: { runId: string }) {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const { state } = useLocation() as { state: { leftOut?: StartedTestRun['leftOut'] } | null }
  const leftOut = state?.leftOut ?? []
  const [loaded, setLoaded] = useState<{ run: TestRun; results: TestResult[] } | null>(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rerunning, setRerunning] = useState(false)

  useEffect(() => {
    let current = true
    // The run first: once it has ended, its results no longer change.
    testRunsApi
      .get(runId)
      .then(async (run) => ({ run, results: await testRunsApi.results(runId) }))
      .then((next) => {
        if (!current) return
        setLoaded(next)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the test run.'))
      })
    return () => {
      current = false
    }
  }, [runId, version])

  const waiting =
    !!loaded && (isActive(loaded.run) || loaded.results.some(({ aiAnalysisJson }) => aiAnalysisJson?.status === 'QUEUED'))
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [waiting])

  // The trail above moves on as soon as the run has ended.
  const running = !!loaded && isActive(loaded.run)
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) window.dispatchEvent(new Event(DATA_CHANGED))
    wasRunning.current = running
  }, [running])

  async function cancel() {
    setBusy(true)
    try {
      await testRunsApi.cancel(runId)
      setError(null)
    } catch (err) {
      setError(messageOf(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }

  const back = <Link viewTransition className="button button--secondary" to={listAddress(`/projects/${projectId}/test-runs`)}>All test runs</Link>
  if (!loaded) {
    return (
      <section>
        <PageHeader icon="test-runs" eyebrow="Test runs" title="Test run" description="" actions={back} />
        {error ? (
          <div className="alert alert--danger" role="alert">{error}</div>
        ) : (
          <Loading label="Loading test run…" />
        )}
      </section>
    )
  }

  const { run, results } = loaded
  const active = isActive(run)
  const badge = RUN_STATUS[run.status]
  const countOf = (wanted: TestResult['status']) => results.filter(({ status }) => status === wanted).length
  const done = results.filter(({ status }) => status !== null).length
  const currentId = run.status === 'RUNNING' ? results.find(({ status }) => status === null)?.id : undefined
  const unfinished = results.flatMap(({ status, testCaseId }) => (status !== 'PASSED' && testCaseId ? [testCaseId] : []))

  return (
    <section>
      <PageHeader
        icon="test-runs"
        eyebrow="Test run"
        title={run.configJson.environmentName}
        description={`${countTests(run.totalTests)}, started ${new Date(run.createdAt).toLocaleString()}`}
        actions={
          <div className="row-actions">
            {back}
            {!active && <ExportButtons name="test-run" loadCsv={() => testRunsApi.loadCsv(runId)} onError={setError} />}
            {active && <button className="button button--danger" disabled={busy} onClick={() => void cancel()}>Cancel run</button>}
            {!active && unfinished.length > 0 && (
              <button className="button" onClick={() => setRerunning(true)}>Run {countTests(unfinished.length)} again</button>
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
          <div className="verdict">
            <PassRing large tests={{ approved: run.totalTests, passed: countOf('PASSED'), failed: countOf('FAILED') }} />
            {active ? (
              <div className="verdict__text" role="status">
                <p className="muted">
                  {run.status === 'QUEUED' ? 'Waiting for the worker. Other runs may be ahead of this one.' : `${done} of ${run.totalTests} done`}
                </p>
                <progress className="progress" max={run.totalTests} value={done} aria-label="Tests done" />
              </div>
            ) : (
              <p className="prose verdict__text">{summarize(run)}</p>
            )}
          </div>
          {run.errorSummary && <div className="alert alert--danger" role="alert">{run.errorSummary}</div>}
          <dl className="detail-list detail-list--columns">
            <div><dt>Address</dt><dd className="endpoint-path">{run.baseUrl}</dd></div>
            {run.startedAt && run.completedAt && (
              <div><dt>Duration</dt><dd>{formatDuration(Date.parse(run.completedAt) - Date.parse(run.startedAt))}</dd></div>
            )}
            {!run.scopeJson.picked && (
              <div><dt>Scope</dt><dd>{[...run.scopeJson.modules, ...run.scopeJson.types].join(', ') || 'All approved tests'}</dd></div>
            )}
          </dl>
          {leftOut.length > 0 && (
            <details>
              <summary>{countTests(leftOut.length)} could not run here</summary>
              <ul className="plain-list">
                {leftOut.map(({ title, reason }, index) => (
                  <li key={index}>{title}<div className="table-subtext">{reason}</div></li>
                ))}
              </ul>
            </details>
          )}
        </article>

        {results.map((result) => (
          <ResultCard
            key={result.id}
            projectId={projectId}
            result={result}
            running={result.id === currentId}
            onChange={(next) => setLoaded({ run, results: results.map((item) => (item.id === next.id ? next : item)) })}
          />
        ))}
      </div>

      {rerunning && (
        <StartRunDialog
          projectId={projectId}
          testCaseIds={unfinished}
          environmentId={run.environmentId}
          onClose={() => setRerunning(false)}
        />
      )}
    </section>
  )
}
