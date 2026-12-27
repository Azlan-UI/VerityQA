import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, planningApi, testCasesApi } from '../../lib/apiClient'
import type { AiStatus, PlanningRun, Requirement } from '../../types/api'

const POLL_MS = 2000

const STATUS = {
  QUEUED: { label: 'Waiting', tone: 'neutral' },
  RUNNING: { label: 'Writing tests', tone: 'warning' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
} as const

const count = (n: number) => `${n} test case${n === 1 ? '' : 's'}`
const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)
const isActive = (run: PlanningRun | null) => run?.status === 'QUEUED' || run?.status === 'RUNNING'

function Details({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <details>
      <summary>{title} ({items.length})</summary>
      <ul className="plain-list">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </details>
  )
}

/** Drafts test cases for an approved requirement, with AI or from templates. */
export function DraftingCard({ requirement }: { requirement: Requirement }) {
  const { projectId, id } = requirement
  const [ai, setAi] = useState<AiStatus | null>(null)
  const [run, setRun] = useState<PlanningRun | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const active = isActive(run)

  useEffect(() => {
    let current = true
    planningApi
      .status()
      .then((status) => {
        if (current) setAi(status)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    let current = true
    Promise.all([planningApi.latestRun(projectId, id), testCasesApi.list(projectId, { requirementId: id, page: 1, limit: 1 })])
      .then(([latest, cases]) => {
        if (!current) return
        setRun(latest)
        setTotal(cases.total)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the test cases.'))
      })
    return () => {
      current = false
    }
  }, [projectId, id, version])

  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setVersion((v) => v + 1), POLL_MS)
    return () => clearInterval(timer)
  }, [active])

  async function act(action: () => Promise<string | null>) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      setNotice(await action())
    } catch (err) {
      setError(messageOf(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }

  const draftWithAi = () =>
    act(async () => {
      setRun(await planningApi.start(projectId, id))
      return null
    })
  const addTemplates = () =>
    act(async () => {
      const { created } = await planningApi.useTemplates(projectId, id)
      return created.length > 0
        ? `Added ${count(created.length)} for you to review.`
        : 'Nothing new to add. The project already has all the template tests for this requirement.'
    })
  const cancel = () =>
    act(async () => {
      if (run) await planningApi.cancel(projectId, run.id)
      return null
    })

  const summary = run?.summaryJson
  return (
    <article className="card stack">
      <div className="card-heading">
        <h2 className="card__title">Test cases</h2>
        {run && <StatusBadge tone={STATUS[run.status].tone}>{STATUS[run.status].label}</StatusBadge>}
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {notice && <div className="alert alert--success" role="status">{notice}</div>}

      <p className="muted">
        {total ? `This requirement has ${count(total)}.` : 'No test cases yet.'} Drafts use only what discovery and imports found, and you review each one.
      </p>
      <div className="row-actions">
        <button className="button" disabled={busy || active || !ai?.ready} onClick={() => void draftWithAi()}>Draft with AI</button>
        <button className="button button--secondary" disabled={busy || active} onClick={() => void addTemplates()}>Use templates</button>
        {active && <button className="button button--secondary" disabled={busy} onClick={() => void cancel()}>Cancel</button>}
        <Link viewTransition className="button button--secondary" to={`/projects/${projectId}/test-cases?requirementId=${id}`}>
          {total ? 'Review test cases' : 'Write one yourself'}
        </Link>
      </div>
      {ai && !ai.ready && <p className="muted">AI drafting isn't available: {ai.problem} Templates and your own tests still work.</p>}

      {active && <p className="muted" role="status">The local AI model is working. This can take a few minutes, and you can leave this page.</p>}
      {run?.status === 'FAILED' && <div className="alert alert--danger">{run.errorSummary}</div>}
      {summary && !active && (
        <>
          <p>The last AI run added {count(summary.created)} with {run.configJson.model}.</p>
          <Details title="Questions from the AI" items={summary.questions} />
          <Details title="Left out" items={summary.rejected.map(({ title, reason }) => `${title}: ${reason}`)} />
          <Details title="Modules skipped" items={summary.skipped.map(({ module, reason }) => `${module}: ${reason}`)} />
        </>
      )}
    </article>
  )
}
