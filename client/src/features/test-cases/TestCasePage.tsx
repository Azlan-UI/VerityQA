import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { listAddress } from '../../hooks/useFilters'
import { ApiError, testCasesApi } from '../../lib/apiClient'
import type { TestCaseDetails } from '../../types/api'
import { TEST_TYPES } from '../requirements/labels'
import { AUTHORS, CASE_STATUS, describeCheck, describeStep, PRIORITIES } from './labels'
import { TestCaseDialog } from './TestCaseDialog'

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="list-title">{title}</h3>
      <ul className="plain-list">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </div>
  )
}

export function TestCasePage() {
  const { id: projectId = '', testCaseId = '' } = useParams<{ id: string; testCaseId: string }>()
  const [testCase, setTestCase] = useState<TestCaseDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [dialog, setDialog] = useState<'edit' | 'reject' | 'archive' | null>(null)

  useEffect(() => {
    let current = true
    testCasesApi
      .get(testCaseId)
      .then((loaded) => {
        if (current) setTestCase(loaded)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the test case.'))
      })
    return () => {
      current = false
    }
  }, [testCaseId])

  async function approve() {
    setBusy(true)
    setError(null)
    try {
      setTestCase(await testCasesApi.approve(testCaseId))
    } catch (err) {
      setError(messageOf(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  function finish(saved: TestCaseDetails) {
    setTestCase(saved)
    setError(null)
    setDialog(null)
  }

  const back = <Link viewTransition className="button button--secondary" to={listAddress(`/projects/${projectId}/test-cases`)}>All test cases</Link>
  if (!testCase) {
    return (
      <section>
        <PageHeader icon="test-cases" eyebrow="Test cases" title="Test case" description="" actions={back} />
        {error ? (
          <div className="alert alert--danger" role="alert">{error}</div>
        ) : (
          <Loading label="Loading test case…" />
        )}
      </section>
    )
  }

  const { status, missing, requirementId } = testCase
  const editable = status !== 'ARCHIVED'
  const badge = CASE_STATUS[status]

  return (
    <section>
      <PageHeader
        icon="test-cases"
        eyebrow="Test case"
        title={testCase.title}
        description={testCase.description ?? ''}
        actions={
          <div className="row-actions">
            {back}
            {editable && <button className="button button--secondary" disabled={busy} onClick={() => setDialog('edit')}>Edit</button>}
            {editable && <button className="button button--danger" disabled={busy} onClick={() => setDialog('archive')}>Archive</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <div className="stack">
        <article className="card stack">
          <div className="card-heading">
            <h2 className="card__title">Review</h2>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          </div>
          {status === 'REJECTED' && testCase.rejectionReason && <p className="prose">Reason: {testCase.rejectionReason}</p>}
          {editable && (
            <div className="row-actions">
              {status !== 'APPROVED' && (
                <button className="button" disabled={busy || missing.length > 0} onClick={() => void approve()}>Approve</button>
              )}
              {status === 'APPROVED' && (
                <Link viewTransition className="button" to={`/projects/${projectId}/test-runs?testCaseId=${testCaseId}`}>Run this test</Link>
              )}
              {status !== 'REJECTED' && (
                <button className="button button--secondary" disabled={busy} onClick={() => setDialog('reject')}>Reject</button>
              )}
              <span className="muted">
                {missing.length > 0 ? `${missing.join('. ')} first.` : status === 'APPROVED' ? 'Ready to run.' : 'Only approved test cases can be run.'}
              </span>
            </div>
          )}
          <dl className="detail-list detail-list--columns">
            <div><dt>Module</dt><dd>{testCase.module}</dd></div>
            <div><dt>Test type</dt><dd>{TEST_TYPES[testCase.type]}</dd></div>
            <div><dt>Priority</dt><dd>{PRIORITIES[testCase.priority]}</dd></div>
            <div><dt>Written by</dt><dd>{AUTHORS[testCase.generatedBy]}</dd></div>
            <div><dt>Created</dt><dd>{new Date(testCase.createdAt).toLocaleString()}</dd></div>
            {testCase.reviewedAt && <div><dt>Reviewed</dt><dd>{new Date(testCase.reviewedAt).toLocaleString()}</dd></div>}
            {requirementId && (
              <div><dt>Requirement</dt><dd><Link viewTransition className="table-link" to={`/projects/${projectId}/requirements/${requirementId}`}>View requirement</Link></dd></div>
            )}
            {testCase.evidence.length > 0 && (
              <div><dt>Based on</dt><dd className="endpoint-path">{testCase.evidence.map(({ label }) => label).join(', ')}</dd></div>
            )}
          </dl>
        </article>

        {testCase.assumptionsJson.length > 0 && (
          <article className="card stack">
            <div className="card-heading">
              <h2 className="card__title">Please check</h2>
              <StatusBadge tone="warning">Not confirmed</StatusBadge>
            </div>
            <ul className="plain-list">{testCase.assumptionsJson.map((item) => <li key={item}>{item}</li>)}</ul>
          </article>
        )}

        <article className="card stack">
          <List title="Before the test" items={testCase.preconditionsJson} />
          <div>
            <h2 className="card__title">Steps</h2>
            {testCase.stepsJson.length === 0 ? (
              <p className="muted">No steps yet.</p>
            ) : (
              <ol className="step-list">
                {testCase.stepsJson.map((step, index) => (
                  <li key={index}>
                    {describeStep(step)}
                    {step.body && <pre className="code-block">{step.body}</pre>}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div>
            <h2 className="card__title">Checks</h2>
            {testCase.assertionsJson.length === 0 ? (
              <p className="muted">No checks yet.</p>
            ) : (
              <ul className="plain-list">{testCase.assertionsJson.map((check, index) => <li key={index}>{describeCheck(check)}</li>)}</ul>
            )}
          </div>
          <List title="Input values" items={testCase.inputDataJson.map(({ name, value }) => `${name}: ${value || '(empty)'}`)} />
          <List title="Expected result" items={testCase.expectedResult ? [testCase.expectedResult] : []} />
        </article>
      </div>

      {dialog === 'edit' && (
        <TestCaseDialog projectId={projectId} testCase={testCase} onClose={() => setDialog(null)} onDone={finish} />
      )}
      {dialog === 'reject' && (
        <FormDialog
          title="Reject test case"
          submitLabel="Reject"
          onClose={() => setDialog(null)}
          onSubmit={async () => {
            finish(await testCasesApi.reject(testCaseId, reason.trim()))
            setReason('')
          }}
        >
          <label className="field"><span>Reason (optional)</span>
            <textarea className="input" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            <span className="field-hint">A rejected test isn't suggested again. You can still edit or approve it later.</span>
          </label>
        </FormDialog>
      )}
      {dialog === 'archive' && (
        <FormDialog
          title="Archive test case"
          submitLabel="Archive"
          danger
          onClose={() => setDialog(null)}
          onSubmit={async () => {
            await testCasesApi.archive(testCaseId)
            finish(await testCasesApi.get(testCaseId))
          }}
        >
          <p className="muted">It stays readable but can't be edited or run. This can't be undone.</p>
        </FormDialog>
      )}
    </section>
  )
}
