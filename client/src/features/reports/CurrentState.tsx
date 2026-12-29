import { useState } from 'react'
import { StatusBadge } from '../../components/common/StatusBadge'
import { CountUp } from '../../components/visuals/CountUp'
import { PassRing } from '../../components/visuals/PassRing'
import type { EndpointHealth, ReportSummary } from '../../types/api'
import { formatMs, LOAD_TYPES, RUN_STATUS } from '../performance/labels'
import { countTests, RESULT_STATUS } from '../test-runs/labels'
import { StartRunDialog } from '../test-runs/StartRunDialog'
import { describeLoad, describeQuality } from './labels'
import { ReportLink } from './ReportLink'

interface CurrentStateProps {
  /** Null in the public sample report: nothing can be opened or run. */
  projectId: string | null
  environmentId: string
  summary: ReportSummary
}

export function CurrentState({ projectId, environmentId, summary }: CurrentStateProps) {
  const [rerunning, setRerunning] = useState(false)
  const { tests, modules, problems, endpoints, totalEndpoints, performance } = summary
  const quality = describeQuality(tests)

  return (
    <>
      <article className="card stack">
        <div className="card-heading">
          <h2 className="card__title">Current state</h2>
          <StatusBadge tone={quality.tone}>{quality.label}</StatusBadge>
        </div>
        <div className="state-overview">
          <PassRing tests={tests} large />
          <dl className="detail-list detail-list--columns figures">
            <div><dt>Approved tests</dt><dd><CountUp value={tests.approved} /></dd></div>
            <div><dt>Passed</dt><dd><CountUp value={tests.passed} /></dd></div>
            <div><dt>Failed</dt><dd><CountUp value={tests.failed} /></dd></div>
            <div><dt>Blocked or inconclusive</dt><dd><CountUp value={tests.blocked + tests.inconclusive} /></dd></div>
            <div><dt>Not run</dt><dd><CountUp value={tests.notRun} /></dd></div>
          </dl>
        </div>
        <p className="field-hint">
          Every approved test counts once, with its newest result in this environment. A test counts as not run if it was approved again after its last run.
        </p>
      </article>

      {problems.length > 0 && (
        <article className="card">
          <div className="card-heading">
            <h2 className="card__title">Needs attention</h2>
            {projectId !== null && <button className="button button--sm" onClick={() => setRerunning(true)}>Run {countTests(problems.length)} again</button>}
          </div>
          <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="data-table">
              <thead><tr><th>Test</th><th>Result</th><th>Tested</th></tr></thead>
              <tbody>
                {problems.map((problem) => (
                  <tr key={problem.testCaseId}>
                    <td>
                      <ReportLink projectId={projectId} path={`test-runs/${problem.testRunId}`}>{problem.title}</ReportLink>
                      <div className="table-subtext">{problem.module}{problem.errorSummary && `: ${problem.errorSummary}`}</div>
                    </td>
                    <td><StatusBadge tone={RESULT_STATUS[problem.status].tone}>{RESULT_STATUS[problem.status].label}</StatusBadge></td>
                    <td>{new Date(problem.testedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {modules.length > 0 && (
        <article className="card">
          <h2 className="card__title">By module</h2>
          <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="data-table">
              <thead><tr><th>Module</th><th>Approved</th><th>Passed</th><th>Failed</th><th>Blocked or inconclusive</th><th>Not run</th><th>State</th></tr></thead>
              <tbody>
                {modules.map((counts) => {
                  const state = describeQuality(counts)
                  return (
                    <tr key={counts.module}>
                      <td>{counts.module}</td>
                      <td>{counts.approved}</td>
                      <td>{counts.passed}</td>
                      <td>{counts.failed}</td>
                      <td>{counts.blocked + counts.inconclusive}</td>
                      <td>{counts.notRun}</td>
                      <td><StatusBadge tone={state.tone}>{state.label}</StatusBadge></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {totalEndpoints + endpoints.length > 0 && <Endpoints projectId={projectId} endpoints={endpoints} total={totalEndpoints} />}

      {performance && (
        <article className="card stack">
          <div className="card-heading">
            <h2 className="card__title">Newest performance test</h2>
            <StatusBadge tone={RUN_STATUS[performance.status].tone}>{RUN_STATUS[performance.status].label}</StatusBadge>
          </div>
          <p className="prose">{describeLoad(performance)}</p>
          <p className="field-hint">
            <ReportLink projectId={projectId} path={`performance-runs/${performance.id}`}>
              {LOAD_TYPES[performance.type].label} test of {new Date(performance.createdAt).toLocaleString()}
            </ReportLink>
            . It describes that test only and does not promise how the application behaves in production.
          </p>
        </article>
      )}

      {rerunning && projectId !== null && (
        <StartRunDialog
          projectId={projectId}
          testCaseIds={problems.map(({ testCaseId }) => testCaseId)}
          environmentId={environmentId}
          onClose={() => setRerunning(false)}
        />
      )}
    </>
  )
}

function Endpoints({ projectId, endpoints, total }: { projectId: string | null; endpoints: EndpointHealth[]; total: number }) {
  return (
    <article className="card">
      <h2 className="card__title">API endpoints</h2>
      <p className="muted">
        {endpoints.length === 0
          ? `None of the ${total} known endpoints has a result here.`
          : `Only endpoints with a result are listed.${total > 0 ? ` The project knows ${total} in total.` : ''}`}
      </p>
      {endpoints.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="data-table">
            <thead><tr><th>Endpoint</th><th>Tests</th><th>95% within</th><th>Failed under load</th></tr></thead>
            <tbody>
              {endpoints.map((endpoint) => {
                const { method, path, passed, failed, unclear, performance } = endpoint
                return (
                  <tr key={`${method} ${path}`}>
                    <td className="endpoint-path">{method} {path}</td>
                    <td>
                      {passed + failed + unclear === 0
                        ? 'No test'
                        : [passed && `${passed} passed`, failed && `${failed} failed`, unclear && `${unclear} unclear`].filter(Boolean).join(', ')}
                    </td>
                    {performance ? (
                      <>
                        <td>
                          <ReportLink projectId={projectId} path={`performance-runs/${performance.runId}`}>{formatMs(performance.p95Ms)}</ReportLink>
                          <div className="table-subtext">Pass mark {performance.passed ? 'met' : 'missed'}</div>
                        </td>
                        <td>{performance.errorPercent}%</td>
                      </>
                    ) : (
                      <td colSpan={2}>Not measured</td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}
