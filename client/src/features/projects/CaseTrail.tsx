import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { CaseIcon } from '../../components/visuals/CaseIcon'
import { RedThread } from '../../components/visuals/RedThread'
import { STEP_NAMES, UNKNOWN_STEPS } from './progress'
import { useProgress } from './useProgress'

interface CaseTrailProps {
  projectId: string
  /** Named where the page itself does not say which project this is. */
  name?: string
}

/** How far the project has come, and the one thing to do next. */
export function CaseTrail({ projectId, name }: CaseTrailProps) {
  const { data, error, reload } = useProgress(projectId)
  const base = `/projects/${projectId}`

  if (error) {
    return (
      <div className="card trail">
        <div className="trail__head">
          <p className="trail__advice" role="alert">The progress of this project could not be loaded.</p>
          <button type="button" className="button button--secondary" onClick={reload}>Try again</button>
        </div>
      </div>
    )
  }

  const reached = data ? Math.min(data.current, STEP_NAMES.length - 1) : 0
  return (
    <section className="card trail" aria-labelledby="trail-title" aria-busy={!data}>
      <div className="trail__head">
        <div>
          <h2 className="card__title" id="trail-title">{name ? <>Pick up where you left off: <Link viewTransition className="trail__project" to={base} state={{ name }}>{name}</Link></> : data?.current === STEP_NAMES.length ? 'Case on file' : 'Your next step'}</h2>
          <p className="trail__advice">{data ? data.advice.text : 'Looking at the case so far…'}</p>
        </div>
        {data && <Link viewTransition className="button" to={`${base}/${data.advice.path}`}>{data.advice.label}</Link>}
      </div>
      <div className="trail__board" style={{ '--reached': reached } as CSSProperties}>
        <RedThread />
        <ol className="trail__steps">
          {(data?.steps ?? UNKNOWN_STEPS).map(({ title, icon, state, done, path }, index) => {
            const kind = done ? 'done' : data?.current === index ? 'next' : 'later'
            const content = (
              <>
                <span className="trail__pin"><CaseIcon name={icon} /></span>
                <span className="trail__text">
                  <strong>{title}{kind === 'done' && <span className="sr-only"> (done)</span>}</strong>
                  <span>{state}</span>
                </span>
              </>
            )
            return (
              <li key={title} className={`trail__step trail__step--${kind}`} aria-current={kind === 'next' ? 'step' : undefined} style={{ '--step': index } as CSSProperties}>
                {path ? <Link viewTransition className="trail__link" to={`${base}/${path}`}>{content}</Link> : <span className="trail__link">{content}</span>}
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
