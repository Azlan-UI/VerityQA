import { PRIORITIES } from '../../features/test-cases/labels'
import type { FailureAnalysis } from '../../types/api'

export function AiAnalysis({ analysis }: { analysis: FailureAnalysis }) {
  if (analysis.status === 'QUEUED') {
    return <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>The AI model is looking at the results...</span></div>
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
