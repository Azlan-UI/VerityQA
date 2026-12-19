import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, projectsApi, testCasesApi, testRunsApi } from '../../lib/apiClient'
import type { Paginated, TestRun } from '../../types/api'
import { countTests, isActive, RUN_STATUS, summarize } from './labels'
import { StartRunDialog } from './StartRunDialog'

const PAGE_SIZE = 20
const POLL_MS = 3000

export function TestRunsPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const testCaseId = searchParams.get('testCaseId')
  const [projectName, setProjectName] = useState('')
  const [approved, setApproved] = useState<number | null>(null)
  const [runs, setRuns] = useState<Paginated<TestRun> | null>(null)
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.get(projectId), testCasesApi.list(projectId, { status: 'APPROVED', page: 1, limit: 1 })])
      .then(([project, cases]) => {
        if (!current) return
        setProjectName(project.name)
        setApproved(cases.total)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load the project.')
      })
    return () => {
      current = false
    }
  }, [projectId])

  useEffect(() => {
    let current = true
    testRunsApi
      .list(projectId, { status, page, limit: PAGE_SIZE })
      .then((list) => {
        if (!current) return
        setRuns(list)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load test runs.')
      })
    return () => {
      current = false
    }
  }, [projectId, status, page, version])

  const active = runs?.items.some(isActive) ?? false
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [active])

  function closeDialog() {
    setStarting(false)
    if (testCaseId) setSearchParams({}, { replace: true })
  }

  const totalPages = runs ? Math.max(1, Math.ceil(runs.total / PAGE_SIZE)) : 1

  return (
    <section>
      <PageHeader
        eyebrow={projectName || 'Project'}
        title="Test runs"
        description="Run approved tests against an environment and see what happened."
        actions={
          <div className="row-actions">
            <Link className="button button--secondary" to={`/projects/${projectId}`}>Back to project</Link>
            {!!approved && <button className="button" onClick={() => setStarting(true)}>Run tests</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!runs && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading test runs...</span></div>
      )}

      {runs && runs.total === 0 && !status && (
        <div className="card empty-state">
          <h2 className="card__title">No test runs yet</h2>
          {approved === 0 ? (
            <>
              <p className="muted">Only approved test cases can run. Review some first.</p>
              <div className="row-actions row-actions--center">
                <Link className="button" to={`/projects/${projectId}/test-cases`}>Go to test cases</Link>
              </div>
            </>
          ) : (
            <p className="muted">{approved !== null && `${countTests(approved)} approved and ready to run.`}</p>
          )}
        </div>
      )}

      {runs && (runs.total > 0 || status) && (
        <div className="card table-card">
          <div className="toolbar">
            <label className="field">
              <span className="sr-only">Status</span>
              <select
                className="input"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">Any status</option>
                {Object.entries(RUN_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          {runs.items.length === 0 ? (
            <p className="muted">No test runs have this status.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Started</th><th>Environment</th><th>Tests</th><th>Status</th></tr></thead>
                <tbody>
                  {runs.items.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <Link className="table-link" to={`/projects/${projectId}/test-runs/${run.id}`}>
                          {new Date(run.createdAt).toLocaleString()}
                        </Link>
                      </td>
                      <td>
                        {run.configJson.environmentName}
                        <div className="table-subtext endpoint-path">{run.baseUrl}</div>
                      </td>
                      <td>
                        {countTests(run.totalTests)}
                        <div className="table-subtext">{summarize(run)}</div>
                      </td>
                      <td><StatusBadge tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pagination">
            <span className="muted">Page {page} of {totalPages} · {runs.total} {status ? 'matching' : 'total'}</span>
            {totalPages > 1 && (
              <div className="row-actions">
                <button className="button button--secondary button--sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="button button--secondary button--sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}

      {(starting || testCaseId) && (
        <StartRunDialog projectId={projectId} testCaseIds={testCaseId ? [testCaseId] : undefined} onClose={closeDialog} />
      )}
    </section>
  )
}
