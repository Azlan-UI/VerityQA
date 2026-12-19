import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, discoveryApi } from '../../lib/apiClient'
import type { DiscoveredPage, DiscoveredPageDetails, PageField } from '../../types/api'
import { PAGE_STATUS } from './status'

function List({ title, items }: { title: string; items: ReactNode[] }) {
  if (items.length === 0) return null
  return (
    <details>
      <summary>{title} ({items.length})</summary>
      <ul className="plain-list">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </details>
  )
}

const describeField = (field: PageField) => (
  <>
    <strong>{field.label ?? field.name ?? 'Unnamed field'}</strong>{' '}
    <span className="muted">{field.type}{field.required ? ', required' : ''}</span>
  </>
)

export function PageDialog({ page, onClose }: { page: DiscoveredPage; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [details, setDetails] = useState<DiscoveredPageDetails | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  useEffect(() => {
    let current = true
    discoveryApi
      .getPage(page.projectId, page.id)
      .then((result) => {
        if (current) setDetails(result)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load the page.')
      })
    return () => {
      current = false
    }
  }, [page])

  const elements = details?.elementsJson

  return (
    <dialog
      ref={ref}
      className="dialog card modal"
      aria-labelledby="page-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <h2 className="card__title" id="page-title">{page.title ?? page.path}</h2>
      <p className="muted endpoint-path">{page.url}</p>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!details && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading page...</span></div>
      )}
      {details && (
        <div className="stack">
          <dl className="detail-list">
            <div>
              <dt>Result</dt>
              <dd>
                <StatusBadge tone={PAGE_STATUS[details.status].tone}>{PAGE_STATUS[details.status].label}</StatusBadge>
                {details.detail && <div className="table-subtext">{details.detail}</div>}
              </dd>
            </div>
            {details.httpStatus && <div><dt>HTTP status</dt><dd>{details.httpStatus}</dd></div>}
            {details.pageType && <div><dt>Likely page type</dt><dd>{details.pageType}</dd></div>}
            {details.moduleCandidate && <div><dt>Likely module</dt><dd>{details.moduleCandidate}</dd></div>}
          </dl>
          {elements && (
            <section className="stack">
              <h3>On this page</h3>
              <List title="Headings" items={elements.headings.map((heading) => heading.text)} />
              <List
                title="Forms"
                items={elements.forms.map((form) => (
                  <>
                    <strong>{form.name ?? 'Form'}</strong>{' '}
                    <span className="muted endpoint-path">{form.method} {form.action}</span>
                    <ul className="plain-list">
                      {form.fields.map((field, index) => <li key={index}>{describeField(field)}</li>)}
                      {form.buttons.map((button) => <li key={button}><strong>{button}</strong> <span className="muted">button</span></li>)}
                    </ul>
                  </>
                ))}
              />
              <List title="Other fields" items={elements.fields.map(describeField)} />
              <List title="Buttons" items={elements.buttons} />
              <List
                title="Links"
                items={elements.links.map((link) => (
                  <>
                    {link.text || 'No text'} {link.external && <span className="muted">(another site)</span>}
                    <div className="table-subtext endpoint-path">{link.url}</div>
                  </>
                ))}
              />
              <List
                title="Page areas"
                items={elements.landmarks.map(({ role, name }) => (name ? `${role}: ${name}` : role))}
              />
            </section>
          )}
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="button button--secondary" onClick={onClose}>Close</button>
      </div>
    </dialog>
  )
}
