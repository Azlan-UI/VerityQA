import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { CurrentState } from '../reports/CurrentState'
import { PerformanceHistory, TestHistory } from '../reports/RunHistory'
import { ResultCard } from '../test-runs/ResultCard'
import { PublicLayout } from './PublicLayout'
import { SAMPLE_HISTORY, SAMPLE_RESULTS, SAMPLE_SUMMARY } from './sampleReport'

/** What a project looks like after a week of testing, for whoever has no account yet. */
export function SampleReportPage() {
  const { projectName, environment } = SAMPLE_SUMMARY
  return (
    <PublicLayout>
      <div className="public-page">
        <PageHeader
          icon="report"
          eyebrow="Sample report"
          title={projectName}
          description="This is what you get after testing a website for a week. The shop and all its numbers are made up; the page is the real one."
          actions={<Link viewTransition className="button" to="/register">Test your own site</Link>}
        />
        <div className="stack">
          <CurrentState projectId={null} environmentId={environment?.id ?? ''} summary={SAMPLE_SUMMARY} />
          <section className="stack" aria-labelledby="sample-failures">
            <div className="public-aside">
              <h2 id="sample-failures">What went wrong, step by step</h2>
              <p>Every failed test shows what was done, which check was wrong and, if you ask for it, what the AI makes of it.</p>
            </div>
            {SAMPLE_RESULTS.map((result, index) => <ResultCard key={result.id} result={result} open={index === 0} />)}
          </section>
          <TestHistory projectId={null} runs={SAMPLE_HISTORY.testRuns} frequentFailures={SAMPLE_HISTORY.frequentFailures} />
          <PerformanceHistory projectId={null} runs={SAMPLE_HISTORY.performanceRuns} />
          <div className="public-aside public-aside--end">
            <h2>Your site could have one of these</h2>
            <Link viewTransition className="button" to="/register">Create account</Link>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
