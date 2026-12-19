import { useCallback, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ExportButtons } from '../../components/common/ExportButtons'
import { PageHeader } from '../../components/common/PageHeader'
import { useLoad } from '../../hooks/useLoad'
import { reportsApi } from '../../lib/apiClient'
import { CurrentState } from './CurrentState'
import { PerformanceHistory, TestHistory } from './RunHistory'

export function ReportPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [search, setSearch] = useSearchParams()
  const environmentId = search.get('environment') ?? ''
  const load = useCallback(
    async () => {
      const [summary, history] = await Promise.all([
        reportsApi.summary(projectId, environmentId),
        reportsApi.history(projectId, environmentId),
      ])
      return { summary, history }
    },
    [projectId, environmentId],
  )
  const { data, error } = useLoad(load)
  const [exportError, setExportError] = useState<string | null>(null)

  const back = <Link className="button button--secondary" to={`/projects/${projectId}`}>Back to project</Link>
  if (!data) {
    return (
      <section>
        <PageHeader eyebrow="Report" title="Project report" description="" actions={back} />
        {error ? (
          <div className="alert alert--danger" role="alert">{error}</div>
        ) : (
          <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading report...</span></div>
        )}
      </section>
    )
  }

  const { summary, history } = data
  const { environment, environments } = summary
  return (
    <section>
      <PageHeader
        eyebrow="Report"
        title={summary.projectName}
        description={
          environment
            ? `${environment.name} of ${environment.connectionName} (${environment.baseUrl}), ${new Date(summary.generatedAt).toLocaleString()}`
            : 'Nothing has been tested yet.'
        }
        actions={
          <div className="row-actions">
            {back}
            {environment && (
              <ExportButtons
                name={`report-${summary.projectName.replace(/[^\p{L}\p{N}]+/gu, '-')}`}
                loadCsv={() => reportsApi.loadTestsCsv(projectId, environment.id)}
                onError={setExportError}
              />
            )}
          </div>
        }
      />
      {exportError && <div className="alert alert--danger" role="alert">{exportError}</div>}

      <div className="stack">
        {environments.length > 1 && (
          <label className="field no-print">
            <span>Environment</span>
            <select
              className="input"
              value={environment?.id}
              onChange={(e) => setSearch({ environment: e.target.value }, { replace: true })}
            >
              {environments.map(({ id, name, connectionName }) => <option key={id} value={id}>{name} of {connectionName}</option>)}
            </select>
          </label>
        )}
        {environment ? (
          <>
            <CurrentState projectId={projectId} environmentId={environment.id} summary={summary} />
            <TestHistory projectId={projectId} runs={history.testRuns} frequentFailures={history.frequentFailures} />
            <PerformanceHistory projectId={projectId} runs={history.performanceRuns} />
          </>
        ) : (
          <div className="card empty-state">
            <h2 className="card__title">No results yet</h2>
            <p className="muted">
              {summary.tests.approved > 0
                ? 'The report fills up after the first test run.'
                : 'Approve a test case and run it. The report fills up after the first run.'}
            </p>
            <div className="row-actions row-actions--center">
              <Link className="button" to={`/projects/${projectId}/${summary.tests.approved > 0 ? 'test-runs' : 'test-cases'}`}>
                {summary.tests.approved > 0 ? 'Go to test runs' : 'Go to test cases'}
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
