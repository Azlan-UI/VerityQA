import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { listAddress } from '../../hooks/useFilters'
import { ApiError, requirementsApi } from '../../lib/apiClient'
import type { ApplicationModule, RequirementDetails, ScopedModule } from '../../types/api'
import { DraftingCard } from '../test-cases/DraftingCard'
import { evidenceSummary, statusOf, TEST_TYPES } from './labels'
import { RequirementDialog } from './RequirementDialog'

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

const DECISION = {
  SELECTED: { label: 'In scope', tone: 'success' },
  SUGGESTED: { label: 'Suggested', tone: 'warning' },
  DECLINED: { label: 'Left out', tone: 'neutral' },
} as const

function Evidence({ item }: { item: ScopedModule }) {
  if (item.basis === 'ASSUMPTION') {
    return (
      <>
        <StatusBadge tone="warning">Assumption</StatusBadge>
        <div className="table-subtext">No page or endpoint found</div>
      </>
    )
  }
  const hidden = item.pageCount + item.endpointCount - item.pages.length - item.endpoints.length
  return (
    <details>
      <summary>{evidenceSummary(item)}</summary>
      <ul className="plain-list">
        {item.pages.map((page) => <li key={page.id} className="endpoint-path">{page.path}</li>)}
        {item.endpoints.map((endpoint) => <li key={endpoint.id} className="endpoint-path">{endpoint.method} {endpoint.path}</li>)}
        {hidden > 0 && <li className="muted">and {hidden} more</li>}
      </ul>
    </details>
  )
}

export function RequirementPage() {
  const { id: projectId = '', requirementId = '' } = useParams<{ id: string; requirementId: string }>()
  const [requirement, setRequirement] = useState<RequirementDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'edit' | 'archive' | null>(null)

  useEffect(() => {
    let current = true
    requirementsApi
      .get(projectId, requirementId)
      .then((loaded) => {
        if (current) setRequirement(loaded)
      })
      .catch((err) => {
        if (current) setError(messageOf(err, 'Failed to load the requirement.'))
      })
    return () => {
      current = false
    }
  }, [projectId, requirementId])

  /** With `expected`, the page shows the result at once and takes it back if the server refuses. */
  async function run(action: () => Promise<RequirementDetails>, expected?: Partial<RequirementDetails>) {
    const before = requirement
    setBusy(true)
    setError(null)
    if (before && expected) setRequirement({ ...before, ...expected })
    try {
      setRequirement(await action())
    } catch (err) {
      setRequirement(before)
      setError(messageOf(err, 'Something went wrong. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const back = <Link viewTransition className="button button--secondary" to={listAddress(`/projects/${projectId}/requirements`)}>All requirements</Link>
  if (!requirement) {
    return (
      <section>
        <PageHeader icon="requirements" eyebrow="Requirements" title="Requirement" description="" actions={back} />
        {error ? (
          <div className="alert alert--danger" role="alert">{error}</div>
        ) : (
          <Loading label="Loading requirement…" />
        )}
      </section>
    )
  }

  const { analysis, modules, declinedModules, suggestedModules, status } = requirement
  const editable = status !== 'ARCHIVED'
  const badge = statusOf(requirement)

  const decided = (module: ApplicationModule, decision: ScopedModule['decision']) => ({
    analysis: { ...analysis, modules: analysis.modules.map((item) => (item.module === module ? { ...item, decision } : item)) },
  })
  const add = (module: ApplicationModule) =>
    run(() => requirementsApi.update(projectId, requirementId, { modules: [...modules, module] }), decided(module, 'SELECTED'))
  const leaveOut = (module: ApplicationModule) =>
    run(
      () =>
        requirementsApi.update(projectId, requirementId, {
          modules: modules.filter((item) => item !== module),
          declinedModules: [...declinedModules, module],
        }),
      decided(module, 'DECLINED'),
    )

  return (
    <section>
      <PageHeader
        icon="requirements"
        eyebrow="Requirements"
        title="Requirement"
        description="Check the scope, decide on the suggestions, then approve it."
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
            <h2 className="card__title">What to test</h2>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
          </div>
          <p className="prose">{requirement.description}</p>
          <dl className="detail-list">
            <div><dt>Test types</dt><dd>{requirement.testTypes.map((type) => TEST_TYPES[type]).join(', ')}</dd></div>
            <div><dt>Created</dt><dd>{new Date(requirement.createdAt).toLocaleString()}</dd></div>
            {status === 'APPROVED' && requirement.approvedAt && (
              <div><dt>Approved</dt><dd>{new Date(requirement.approvedAt).toLocaleString()}</dd></div>
            )}
          </dl>
        </article>

        <article className="card stack table-card">
          <div className="card-heading"><h2 className="card__title">Scope</h2></div>
          {analysis.modules.length === 0 ? (
            <p className="muted">No modules selected yet. Choose them with Edit.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Module</th><th>Evidence</th><th>Decision</th>{editable && <th>Actions</th>}</tr></thead>
                <tbody>
                  {analysis.modules.map((item) => (
                    <tr key={item.module}>
                      <td><strong>{item.module}</strong><div className="table-subtext">{item.reason}</div></td>
                      <td><Evidence item={item} /></td>
                      <td><StatusBadge tone={DECISION[item.decision].tone}>{DECISION[item.decision].label}</StatusBadge></td>
                      {editable && (
                        <td>
                          <div className="row-actions">
                            {item.decision !== 'SELECTED' && (
                              <button className="button button--sm" disabled={busy} aria-label={`Add ${item.module}`} onClick={() => void add(item.module)}>Add</button>
                            )}
                            {item.decision !== 'DECLINED' && (
                              <button className="button button--secondary button--sm" disabled={busy} aria-label={`Leave out ${item.module}`} onClick={() => void leaveOut(item.module)}>Leave out</button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {status === 'DRAFT' && (
            <div className="row-actions">
              <button
                className="button"
                disabled={busy || suggestedModules.length > 0 || modules.length === 0}
                onClick={() => void run(() => requirementsApi.approve(projectId, requirementId))}
              >
                Approve scope
              </button>
              <span className="muted">
                {suggestedModules.length > 0
                  ? `Add or leave out ${suggestedModules.join(', ')} first.`
                  : modules.length === 0
                    ? 'Select at least one module first.'
                    : 'Test cases will cover only these modules.'}
              </span>
            </div>
          )}
          {status === 'APPROVED' && <p className="muted">Changing the text, modules or test types will need a new approval.</p>}
        </article>

        {status === 'APPROVED' && <DraftingCard requirement={requirement} />}

        {editable && analysis.questions.length > 0 && (
          <article className="card stack">
            <div className="card-heading"><h2 className="card__title">Questions for you</h2></div>
            <ul className="plain-list">{analysis.questions.map((question) => <li key={question}>{question}</li>)}</ul>
            <p className="muted">You can still approve. These modules stay marked as assumptions until discovery or an import finds them.</p>
          </article>
        )}
      </div>

      {dialog === 'edit' && (
        <RequirementDialog
          projectId={projectId}
          requirement={requirement}
          onClose={() => setDialog(null)}
          onDone={(saved) => {
            setRequirement(saved)
            setError(null)
            setDialog(null)
          }}
        />
      )}
      {dialog === 'archive' && (
        <FormDialog
          title="Archive requirement"
          submitLabel="Archive"
          danger
          onClose={() => setDialog(null)}
          onSubmit={async () => {
            await requirementsApi.archive(projectId, requirementId)
            setRequirement(await requirementsApi.get(projectId, requirementId))
            setDialog(null)
          }}
        >
          <p className="muted">It stays readable but can't be edited or used for new tests. This can't be undone.</p>
        </FormDialog>
      )}
    </section>
  )
}
