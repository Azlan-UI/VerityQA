import { useEffect, useRef, type CSSProperties } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CaseIcon } from '../../components/visuals/CaseIcon'
import { RedThread } from '../../components/visuals/RedThread'
import { STEP_NAMES, UNKNOWN_STEPS } from './progress'
import { useProgress } from './useProgress'

/** The trail in one line, above every part of a project. It stays while the pages below it change. */
export function CaseThread({ projectId }: { projectId: string }) {
  const { data, error, reload } = useProgress(projectId)
  const { pathname } = useLocation()
  const base = `/projects/${projectId}`

  // The AI may have drafted tests since the last page.
  const last = useRef(pathname)
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    reload()
  }, [pathname, reload])

  // Nothing is left to do in an archived project.
  if (data?.archived) return null

  const reached = data ? Math.min(data.current, STEP_NAMES.length - 1) : 0
  const isHere = (path: string) => pathname === `${base}/${path}`
  return (
    <nav className="thread no-print" aria-label="Progress of this project" aria-busy={!data && !error}>
      <div className="thread__board" style={{ '--reached': reached } as CSSProperties}>
        <RedThread />
        <ol className="thread__steps">
          {(data?.steps ?? UNKNOWN_STEPS).map(({ title, icon, state, done, path }, index) => {
            const kind = done ? 'done' : data?.current === index ? 'next' : 'later'
            const content = (
              <>
                <span className="thread__pin"><CaseIcon name={icon} /></span>
                <span className="thread__name">{title}<span className="sr-only">: {state}</span></span>
              </>
            )
            return (
              <li key={title} className={`thread__step thread__step--${kind}`} style={{ '--step': index } as CSSProperties}>
                {path
                  ? <Link viewTransition className="thread__link" to={`${base}/${path}`} title={state} aria-current={isHere(path) ? 'page' : undefined}>{content}</Link>
                  : <span className="thread__link">{content}</span>}
              </li>
            )
          })}
        </ol>
      </div>
      <div className="thread__advice" role="status">
        {error && <button type="button" className="text-button" onClick={reload}>Load the progress again</button>}
        {data && (isHere(data.advice.path)
          ? <p className="thread__here" key={data.advice.text}><span className="thread__way">Next step, on this page</span>{data.advice.label}</p>
          : <Link viewTransition className="thread__next" key={data.advice.text} to={`${base}/${data.advice.path}`}><span><span className="thread__way">Next step</span>{data.advice.label}</span><span aria-hidden="true">→</span></Link>)}
      </div>
    </nav>
  )
}
