import { useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, testRunsApi } from '../../lib/apiClient'
import type { FailureAnalysis, TestResult } from '../../types/api'
import { TEST_TYPES } from '../requirements/labels'
import { describeCheck, describeStep, PRIORITIES } from '../test-cases/labels'
import { EvidenceView } from './EvidenceView'
import { canExplain, formatDuration, RESULT_STATUS } from './labels'

interface Outcome {
  ok: boolean
  detail: string | null
  durationMs?: number
}

function OutcomeItem({ text, outcome }: { text: string; outcome?: Outcome }) {
  const state = !outcome ? 'Not run' : outcome.ok ? 'OK' : 'Problem'
  return (
    <li>
      <div className="outcome">
        <span>{text}</span>
        <span className={`outcome__state${outcome && !outcome.ok ? ' outcome__state--bad' : ''}`}>
          {state}
          {outcome?.durationMs !== undefined && `, ${formatDuration(outcome.durationMs)}`}
        </span>
      </div>
      {outcome?.detail && <div className="table-subtext">{outcome.detail}</div>}
    </li>
  )
}

function Analysis({ analysis }: { analysis: FailureAnalysis }) {
  if (analysis.status === 'QUEUED') {
    return <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>The AI model is looking at this failure...</span></div>
  }
  if (analysis.status === 'FAILED') {
    return <div className="alert alert--danger" role="alert">{analysis.error}</div>
  }
  return (
    <div className="stack">
      <p className="prose">{analysis.observed}</p>
      <div>
        <h4 className="list-title">Possible causes</h4>
        <ul className="plain-list">{analysis.possibleCauses?.map((item) => <li key={item}>{item}</li>)}</ul>
      </div>
      {!!analysis.nextSteps?.length && (
        <div>
          <h4 className="list-title">What to check</h4>
          <ul className="plain-list">{analysis.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      )}
      <p className="field-hint">
        A guess by {analysis.model}, not a confirmed cause.
        {analysis.severity && ` It rates the severity as ${PRIORITIES[analysis.severity].toLowerCase()}.`}
      </p>
    </div>
  )
}

interface ResultCardProps {
  projectId: string
  result: TestResult
  running: boolean
  onChange: (result: TestResult) => void
}

export function ResultCard({ projectId, result, running, onChange }: ResultCardProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { snapshotJson: test, metricsJson, aiAnalysisJson: analysis, status } = result
  const badge = status && RESULT_STATUS[status]

  async function explain() {
    setBusy(true)
    setError(null)
    try {
      onChange(await testRunsApi.explain(result.id))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="card result-card">
      <summary>
        <span className="result-card__title">{test.title}</span>
        <StatusBadge tone={badge ? badge.tone : 'neutral'}>{badge ? badge.label : running ? 'Running' : 'Waiting'}</StatusBadge>
        {result.errorSummary && <span className="result-card__error">{result.errorSummary}</span>}
      </summary>
      <div className="stack result-card__body">
        <p className="muted">
          {badge && `${badge.meaning} `}
          {test.module}, {TEST_TYPES[test.type]}
          {result.durationMs !== null && `, ${formatDuration(result.durationMs)}`}
          {result.attempts > 1 && `, ${result.attempts} attempts because of a technical problem`}
        </p>
        <div>
          <h3 className="list-title">Steps</h3>
          <ol className="step-list">
            {test.steps.map((step, index) => <OutcomeItem key={index} text={describeStep(step)} outcome={metricsJson?.steps[index]} />)}
          </ol>
        </div>
        <div>
          <h3 className="list-title">Checks</h3>
          <ul className="plain-list">
            {test.assertions.map((check, index) => <OutcomeItem key={index} text={describeCheck(check)} outcome={metricsJson?.checks[index]} />)}
          </ul>
        </div>
        <EvidenceView evidence={result.evidence} title={test.title} />
        {canExplain(result) && (
          <div>
            <h3 className="list-title">AI explanation</h3>
            {error && <div className="alert alert--danger" role="alert">{error}</div>}
            {analysis && <Analysis analysis={analysis} />}
            {analysis?.status !== 'QUEUED' && (
              <div className="row-actions evidence-actions">
                <button className="button button--secondary button--sm" disabled={busy} onClick={() => void explain()}>
                  {analysis ? 'Ask again' : 'Explain with AI'}
                </button>
              </div>
            )}
          </div>
        )}
        {result.testCaseId && (
          <Link className="table-link" to={`/projects/${projectId}/test-cases/${result.testCaseId}`}>Open the test case</Link>
        )}
      </div>
    </details>
  )
}
