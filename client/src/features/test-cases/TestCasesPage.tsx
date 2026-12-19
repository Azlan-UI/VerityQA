import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/common/PageHeader'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ApiError, projectsApi, requirementsApi, testCasesApi } from '../../lib/apiClient'
import type { Paginated, Requirement, TestCase } from '../../types/api'
import { MODULES, TEST_TYPES } from '../requirements/labels'
import { AUTHORS, CASE_STATUS, CASE_TYPES, PRIORITIES } from './labels'
import { TestCaseDialog } from './TestCaseDialog'

const PAGE_SIZE = 20
const NO_FILTERS = { search: '', status: '', type: '', module: '', generatedBy: '', page: 1 }

const FILTERS = [
  { name: 'status', label: 'Status', options: [['', 'Not archived'], ...Object.entries(CASE_STATUS).map(([value, { label }]) => [value, label])] },
  { name: 'type', label: 'Test type', options: [['', 'All types'], ...CASE_TYPES.map((value) => [value, TEST_TYPES[value]])] },
  { name: 'module', label: 'Module', options: [['', 'All modules'], ...MODULES.map((value) => [value, value])] },
  { name: 'generatedBy', label: 'Written by', options: [['', 'Any author'], ...Object.entries(AUTHORS)] },
] as const

export function TestCasesPage() {
  const { id: projectId = '' } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const requirementId = searchParams.get('requirementId') ?? ''
  const navigate = useNavigate()
  const [projectName, setProjectName] = useState('')
  const [requirement, setRequirement] = useState<Requirement | null>(null)
  const [list, setList] = useState<Paginated<TestCase> | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([
      projectsApi.get(projectId),
      requirementId ? requirementsApi.get(projectId, requirementId) : null,
      testCasesApi.list(projectId, { ...filters, requirementId, limit: PAGE_SIZE }),
    ])
      .then(([project, linked, testCases]) => {
        if (!current) return
        setProjectName(project.name)
        setRequirement(linked)
        setList(testCases)
        setError(null)
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load test cases.')
      })
    return () => {
      current = false
    }
  }, [projectId, requirementId, filters])

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setFilters((f) => ({ ...f, search: searchInput.trim(), page: 1 }))
  }

  const { page, ...conditions } = filters
  const filtered = Object.values(conditions).some(Boolean)
  const totalPages = list ? Math.max(1, Math.ceil(list.total / PAGE_SIZE)) : 1
  const setPage = (next: number) => setFilters((f) => ({ ...f, page: next }))
  const canCreate = projectName !== '' && (!requirement || requirement.status === 'APPROVED')

  return (
    <section>
      <PageHeader
        eyebrow={projectName || 'Project'}
        title="Test cases"
        description="Review each test before it can run. Draft them from a requirement, or write your own."
        actions={
          <div className="row-actions">
            {requirement ? (
              <Link className="button button--secondary" to={`/projects/${projectId}/requirements/${requirement.id}`}>Back to requirement</Link>
            ) : (
              <Link className="button button--secondary" to={`/projects/${projectId}`}>Back to project</Link>
            )}
            {canCreate && <button className="button" onClick={() => setCreating(true)}>New test case</button>}
          </div>
        }
      />
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {requirement && (
        <p className="muted">
          Showing tests for one requirement.{' '}
          <Link className="table-link" to={`/projects/${projectId}/test-cases`}>Show all test cases</Link>
        </p>
      )}

      {!list && !error && (
        <div className="page-loading"><div className="spinner" aria-hidden="true" /><span>Loading test cases...</span></div>
      )}

      {list && list.total === 0 && !filtered && (
        <div className="card empty-state">
          <h2 className="card__title">No test cases yet</h2>
          <p className="muted">Open an approved requirement to draft tests from what VerityQA found, or write one yourself.</p>
          <div className="row-actions row-actions--center">
            <Link className="button" to={`/projects/${projectId}/requirements`}>Go to requirements</Link>
            <button className="button button--secondary" onClick={() => setFilters((f) => ({ ...f, status: 'ARCHIVED' }))}>Show archived</button>
          </div>
        </div>
      )}

      {list && (list.total > 0 || filtered) && (
        <div className="card table-card">
          <form className="toolbar" onSubmit={onSearch}>
            <label className="field toolbar__search">
              <span className="sr-only">Search test cases</span>
              <input className="input" placeholder="Search test cases" maxLength={200} value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
            </label>
            {FILTERS.map(({ name, label, options }) => (
              <label className="field" key={name}>
                <span className="sr-only">{label}</span>
                <select className="input" value={filters[name]} onChange={(e) => setFilters((f) => ({ ...f, [name]: e.target.value, page: 1 }))}>
                  {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </select>
              </label>
            ))}
            <button type="submit" className="button button--secondary">Search</button>
          </form>
          {list.items.length === 0 ? (
            <p className="muted">No test cases match these filters.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Test case</th><th>Type</th><th>Priority</th><th>Written by</th><th>Status</th></tr></thead>
                <tbody>
                  {list.items.map((testCase) => (
                    <tr key={testCase.id}>
                      <td>
                        <Link className="table-link" to={`/projects/${projectId}/test-cases/${testCase.id}`}>{testCase.title}</Link>
                        <div className="table-subtext">{testCase.module}</div>
                      </td>
                      <td>{TEST_TYPES[testCase.type]}</td>
                      <td>{PRIORITIES[testCase.priority]}</td>
                      <td>{AUTHORS[testCase.generatedBy]}</td>
                      <td><StatusBadge tone={CASE_STATUS[testCase.status].tone}>{CASE_STATUS[testCase.status].label}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pagination">
            <span className="muted">Page {page} of {totalPages} · {list.total} {filtered ? 'matching' : 'total'}</span>
            {totalPages > 1 && (
              <div className="row-actions">
                <button className="button button--secondary button--sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="button button--secondary button--sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}

      {creating && (
        <TestCaseDialog
          projectId={projectId}
          requirementId={requirement?.id}
          modules={requirement?.modules}
          onClose={() => setCreating(false)}
          onDone={(saved) => navigate(`/projects/${projectId}/test-cases/${saved.id}`)}
        />
      )}
    </section>
  )
}
