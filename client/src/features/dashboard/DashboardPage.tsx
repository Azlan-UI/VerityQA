import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useAuth } from '../../context/AuthContext'
import { useLoad } from '../../hooks/useLoad'
import { reportsApi } from '../../lib/apiClient'
import type { PerformanceRunStatus, ReportOverview, TestRunStatus } from '../../types/api'
import { RUN_STATUS as LOAD_STATUS } from '../performance/labels'
import { describeQuality } from '../reports/labels'
import { countTests, RUN_STATUS } from '../test-runs/labels'

export function DashboardPage() {
  const { user } = useAuth()
  const { data, error } = useLoad(reportsApi.overview)

  return (
    <section>
      <PageHeader
        eyebrow="Dashboard"
        title={`Welcome${user?.name ? `, ${user.name}` : ''}`}
        description="The state of your projects and their newest test runs."
        actions={<Link className="button button--secondary" to="/projects">All projects</Link>}
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {!data && !error && <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading dashboard...</span></div>}
      {data &&
        (data.projects.length === 0 ? (
          <div className="card empty-state">
            <h2 className="card__title">No projects yet</h2>
            <p className="muted">Create a project, connect your application and run your first tests.</p>
            <div className="row-actions row-actions--center"><Link className="button" to="/projects">Create a project</Link></div>
          </div>
        ) : (
          <div className="stack">
            <div className="card-grid">
              {data.projects.map((project) => <ProjectCard key={project.id} project={project} />)}
            </div>
            <RecentRuns runs={data.recentRuns} />
          </div>
        ))}
    </section>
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
    <article className="card">
      <div className="card-heading">
        <h2 className="card__title"><Link className="table-link" to={`/projects/${id}`}>{name}</Link></h2>
        <StatusBadge tone={quality.tone}>{quality.label}</StatusBadge>
      </div>
      {tests.approved > 0 && (
        <p className="muted">
          {tests.passed} of {countTests(tests.approved)} passed{open.length > 0 && `, ${open.join(', ')}`}
        </p>
      )}
      <p className="muted">{lastRunAt ? `Last tested ${new Date(lastRunAt).toLocaleString()}` : 'Not tested yet'}</p>
      {lastRunAt && <Link className="button button--secondary button--sm" to={`/projects/${id}/report`}>Open report</Link>}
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
                      <Link className="table-link" to={`/projects/${projectId}/${isTest ? 'test-runs' : 'performance-runs'}/${id}`}>{projectName}</Link>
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
