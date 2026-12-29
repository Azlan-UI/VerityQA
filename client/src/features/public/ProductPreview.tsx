import { useState } from 'react'
import './preview.css'

interface Example {
  tab: string
  file: string
  code: string
  results: { ok: boolean; text: string; note: string }[]
  verdict: string
}

/** Steps and checks as VerityQA stores them, for a shop that does not exist. */
const EXAMPLES: Example[] = [
  {
    tab: 'Browser',
    file: 'sign-in.json',
    code: `{ "action": "OPEN", "path": "/login" }
{ "action": "FILL", "target": "Email" }
{ "action": "CLICK", "target": "Sign in" }

{ "check": "TEXT_VISIBLE",
  "value": "Welcome back" }`,
    results: [
      { ok: true, text: 'Open /login', note: '412 ms' },
      { ok: true, text: 'Click "Sign in"', note: '96 ms' },
      { ok: true, text: 'Page shows "Welcome back"', note: '38 ms' },
    ],
    verdict: 'Passed, with a screenshot',
  },
  {
    tab: 'API',
    file: 'add-to-cart.json',
    code: `{ "action": "REQUEST",
  "method": "POST",
  "path": "/api/cart",
  "body": { "productId": 1 } }

{ "check": "STATUS_IS", "value": 201 }`,
    results: [
      { ok: true, text: 'Send POST /api/cart', note: '143 ms' },
      { ok: false, text: 'Status is 201', note: 'got 500' },
      { ok: true, text: 'Response is saved as proof', note: 'log' },
    ],
    verdict: 'Bug found before your users did',
  },
  {
    tab: 'Load',
    file: 'busy-day.json',
    code: `{ "test": "LOAD",
  "path": "/products",
  "users": 20,
  "seconds": 60,
  "p95Ms": 500,
  "maxErrorPercent": 1 }`,
    results: [
      { ok: true, text: '20 users for 60 seconds', note: '1,184 requests' },
      { ok: true, text: '95% within 500 ms', note: '212 ms' },
      { ok: true, text: 'At most 1% errors', note: '0%' },
    ],
    verdict: 'Fast enough for a busy day',
  },
]

const TOKENS = /("[^"]*")(\s*:)?|(\b\d+\b)/g

function highlight(code: string) {
  const parts = []
  let end = 0
  for (const match of code.matchAll(TOKENS)) {
    const [whole, text, colon] = match
    const kind = colon ? 'key' : text ? 'text' : 'number'
    parts.push(code.slice(end, match.index), <span key={match.index} className={`code-${kind}`}>{text ?? whole}</span>, colon)
    end = match.index + whole.length
  }
  return [...parts, code.slice(end)]
}

/** A test and its result, next to the form, so visitors see what VerityQA does. */
export function ProductPreview() {
  const [open, setOpen] = useState(0)
  const { file, code, results, verdict } = EXAMPLES[open]
  const passed = results.every(({ ok }) => ok)
  return (
    <section className="preview" aria-label="Example tests">
      <div className="preview__bar">
        {EXAMPLES.map(({ tab }, index) => (
          <button key={tab} type="button" className="preview__tab" aria-pressed={index === open} onClick={() => setOpen(index)}>{tab}</button>
        ))}
        <span className="preview__file">{file}</span>
      </div>
      <pre className="preview__code" key={file}><code>{highlight(code)}</code></pre>
      <div className="preview__run" key={open}>
        <ul>
          {results.map(({ ok, text, note }) => (
            <li key={text} className={ok ? 'is-ok' : 'is-bad'}>
              <span aria-hidden="true">{ok ? '✓' : '✗'}</span>
              <span className="sr-only">{ok ? 'Passed: ' : 'Failed: '}</span>
              <span>{text}</span>
              <span className="preview__note">{note}</span>
            </li>
          ))}
        </ul>
        <p className={passed ? 'preview__verdict is-ok' : 'preview__verdict is-bad'}>{verdict}</p>
      </div>
    </section>
  )
}
