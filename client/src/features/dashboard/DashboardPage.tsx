import { Link } from 'react-router-dom'
import { Loading } from '../../components/common/Loading'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { CountUp } from '../../components/visuals/CountUp'
import { PassRing } from '../../components/visuals/PassRing'
import { StudyScene } from '../../components/visuals/StudyScene'
import { useAuth } from '../../context/AuthContext'
import { useLoad } from '../../hooks/useLoad'
import { reportsApi } from '../../lib/apiClient'
import type { PerformanceRunStatus, ReportOverview, TestRunStatus } from '../../types/api'
import { RUN_STATUS as LOAD_STATUS } from '../performance/labels'
import { CaseTrail } from '../projects/CaseTrail'
import { lastProject } from '../projects/lastProject'
import { ProjectLink } from '../projects/ProjectLink'
import { describeQuality } from '../reports/labels'
import { countTests, RUN_STATUS } from '../test-runs/labels'

export function DashboardPage() {
  const { user } = useAuth()
  const { data, error } = useLoad(reportsApi.overview)
  const current = data && (data.projects.find(({ id }) => id === lastProject()) ?? data.projects.at(0))

  return (
    <section>
      <div className="dashboard-hero">
        <StudyScene />
        <PageHeader
          eyebrow="Dashboard"
          title={`Welcome${user?.name ? `, ${user.name}` : ''}`}
          description="Know what works, what broke and why, before your users tell you."
          actions={<Link viewTransition className="button button--secondary" to="/projects">All projects</Link>}
        />
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!data && !error && <Loading label="Loading dashboard…" shape="cards" />}
      {data &&
        (data.projects.length === 0 ? (
          <div className="card empty-state">
            <h2 className="card__title">No projects yet</h2>
            <p className="muted">Create a project, connect your application and run your first tests.</p>
            <div className="row-actions row-actions--center"><Link viewTransition className="button" to="/projects" state={{ create: true }}>Create a project</Link></div>
          </div>
        ) : (
          <div className="stack">
            {current && <CaseTrail key={current.id} projectId={current.id} name={current.name} />}
            <Totals projects={data.projects} />
            <div className="card-grid">
              {data.projects.map((project) => <ProjectCard key={project.id} project={project} />)}
            </div>
            <RecentRuns runs={data.recentRuns} />
          </div>
        ))}
    </section>
  )
}

function Totals({ projects }: { projects: ReportOverview['projects'] }) {
  const sum = (count: (tests: ReportOverview['projects'][number]['tests']) => number) =>
    projects.reduce((total, { tests }) => total + count(tests), 0)
  const figures = [
    { label: 'Projects', value: projects.length },
    { label: 'Approved tests', value: sum(({ approved }) => approved) },
    { label: 'Passed', value: sum(({ passed }) => passed), tone: 'success' },
    { label: 'Failed', value: sum(({ failed }) => failed), tone: 'danger' },
  ]
  return (
    <dl className="totals">
      {figures.map(({ label, value, tone }) => (
        <div key={label} className={tone && value > 0 ? `totals__item totals__item--${tone}` : 'totals__item'}>
          <dt>{label}</dt>
          <dd><CountUp value={value} /></dd>
        </div>
      ))}
    </dl>
  )
}

function ProjectCard({ project: { id, name, tests, lastRunAt } }: { project: ReportOverview['projects'][number] }) {
  const quality = describeQuality(tests)
  const unclear = tests.blocked + tests.inconclusive
  const open = [
    tests.failed && `${tests.failed} failed`,
    unclear && `${unclear} blocked or inconclusive`,
    tests.notRun && `${tests.notRun} not run`,
  ].filter(Boolean)
  return (
    <article className="card project-card" data-tilt>
      <div className="card-heading">
        <h2 className="card__title"><ProjectLink id={id} name={name} /></h2>
        <StatusBadge tone={quality.tone}>{quality.label}</StatusBadge>
      </div>
      <div className="project-card__state">
        <PassRing tests={tests} />
        <div>
          {tests.approved > 0 && (
            <p>
              {tests.passed} of {countTests(tests.approved)} passed{open.length > 0 && `, ${open.join(', ')}`}
            </p>
          )}
          <p className="field-hint">{lastRunAt ? `Last tested ${new Date(lastRunAt).toLocaleString()}` : 'Not tested yet'}</p>
        </div>
      </div>
      {lastRunAt
        ? <Link viewTransition className="button button--secondary button--sm" to={`/projects/${id}/report`}>Open report</Link>
        : <Link viewTransition className="button button--secondary button--sm" to={`/projects/${id}`} state={{ name }}>Continue setup</Link>}
    </article>
  )
}

function RecentRuns({ runs }: { runs: ReportOverview['recentRuns'] }) {
  return (
    <article className="card">
      <h2 className="card__title">Newest runs</h2>
      {runs.length === 0 ? (
        <p className="muted">Runs appear here after you start the first one.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Project</th><th>Kind</th><th>Result</th><th>Started</th></tr></thead>
            <tbody>
              {runs.map(({ kind, id, projectId, projectName, environmentName, status, createdAt }) => {
                const isTest = kind === 'TEST'
                const badge = isTest ? RUN_STATUS[status as TestRunStatus] : LOAD_STATUS[status as PerformanceRunStatus]
                return (
                  <tr key={id}>
                    <td>
                      <Link viewTransition className="table-link" to={`/projects/${projectId}/${isTest ? 'test-runs' : 'performance-runs'}/${id}`}>{projectName}</Link>
                      <div className="table-subtext">{environmentName}</div>
                    </td>
                    <td>{isTest ? 'Test run' : 'Performance test'}</td>
                    <td><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></td>
                    <td>{new Date(createdAt).toLocaleString()}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}
