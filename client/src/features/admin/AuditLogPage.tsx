import { useCallback } from 'react'
import { Pagination } from '../../components/common/Pagination'
import { Loading } from '../../components/common/Loading'
import { useFilters } from '../../hooks/useFilters'
import { useList } from '../../hooks/useLoad'
import { adminApi } from '../../lib/apiClient'

const LIMIT = 20
const NO_FILTERS = { actorId: '', action: '', entityType: '', from: '', to: '', page: 1 }

const ACTIONS = { CREATE: 'Created', UPDATE: 'Changed', DELETE: 'Deleted' }

const ENTITIES: Record<string, string> = {
  ApiImport: 'API import',
  ApplicationConnection: 'Connection',
  DiscoveryRun: 'Discovery run',
  Environment: 'Environment',
  PerformanceRun: 'Performance test',
  PlanningRun: 'AI planning run',
  Project: 'Project',
  Requirement: 'Requirement',
  TestCase: 'Test case',
  TestRun: 'Test run',
  User: 'User account',
}

/** A day of the user's own time zone as an exact moment. The address may hold something that is no day. */
function toMoment(day: string, time: string): string {
  const moment = new Date(`${day}T${time}`)
  return Number.isNaN(moment.getTime()) ? '' : moment.toISOString()
}

export function AuditLogPage() {
  const [filters, filter] = useFilters(NO_FILTERS)
  const { actorId } = filters
  const { data, error } = useList(
    useCallback(() => {
      const { from, to, ...rest } = filters
      return adminApi.auditLogs({
        ...rest,
        from: toMoment(from, '00:00:00'),
        to: toMoment(to, '23:59:59.999'),
        limit: LIMIT,
      })
    }, [filters]),
  )

  return (
    <>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      <div className="card table-card">
        <div className="toolbar">
          <label className="field">
            <span>Action</span>
            <select className="input" value={filters.action} onChange={(e) => filter({ action: e.target.value })}>
              <option value="">Any action</option>
              {Object.entries(ACTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Type</span>
            <select className="input" value={filters.entityType} onChange={(e) => filter({ entityType: e.target.value })}>
              <option value="">Anything</option>
              {Object.entries(ENTITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input className="input" type="date" max={filters.to} value={filters.from} onChange={(e) => filter({ from: e.target.value })} />
          </label>
          <label className="field">
            <span>To</span>
            <input className="input" type="date" min={filters.from} value={filters.to} onChange={(e) => filter({ to: e.target.value })} />
          </label>
          {actorId && <button className="button button--secondary" onClick={() => filter({ actorId: '' })}>Show all users</button>}
        </div>
        {actorId && <p className="muted">Only what {data?.items[0]?.actor?.name ?? 'one user'} did.</p>}
        {!data && !error && <Loading label="Loading the audit log…" shape="table" />}
        {data?.total === 0 && <p className="muted">Nothing was recorded for this selection.</p>}
        {data && data.total > 0 && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>When</th><th>Who</th><th>What</th><th>Project</th><th>Details</th></tr></thead>
                <tbody>
                  {data.items.map(({ id, createdAt, actor, action, entityType, project, safeMetadata }) => (
                    <tr key={id}>
                      <td>{new Date(createdAt).toLocaleString()}</td>
                      <td>{actor ? <>{actor.name}<div className="table-subtext">{actor.email}</div></> : 'Deleted account'}</td>
                      <td>{safeMetadata?.archived ? 'Archived' : ACTIONS[action]}<div className="table-subtext">{ENTITIES[entityType] ?? entityType}</div></td>
                      <td>{project?.name ?? '-'}</td>
                      <td><Details values={safeMetadata} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={filters.page} limit={LIMIT} total={data.total} onChange={(page) => filter({ page })} />
          </>
        )}
      </div>
    </>
  )
}

function Details({ values }: { values: Record<string, unknown> | null }) {
  // IDs say nothing to a reader.
  const shown = Object.entries(values ?? {}).filter(([name, value]) => !/ids?$/i.test(name) && value !== null)
  if (shown.length === 0) return <>-</>
  return (
    <>
      {shown.map(([name, value]) => (
        <div key={name} className="table-subtext">
          {name.replace(/([A-Z])/g, ' $1').toLowerCase()}: {typeof value === 'object' ? JSON.stringify(value) : String(value)}
        </div>
      ))}
    </>
  )
}
