import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FormDialog } from '../../components/common/FormDialog'
import { ApiError, connectionsApi, testRunsApi } from '../../lib/apiClient'
import type { ApplicationModule, Connection, Environment, TestType } from '../../types/api'
import { MODULES, TEST_TYPES } from '../requirements/labels'
import { CASE_TYPES } from '../test-cases/labels'
import { countTests } from './labels'

interface StartRunDialogProps {
  projectId: string
  /** Exactly these tests. Without it, the developer chooses by module and type. */
  testCaseIds?: string[]
  environmentId?: string | null
  onClose: () => void
}

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item])

export function StartRunDialog({ projectId, testCaseIds, environmentId, onClose }: StartRunDialogProps) {
  const navigate = useNavigate()
  const [targets, setTargets] = useState<{ connection: Connection; environment: Environment }[] | null>(null)
  const [selectedId, setSelectedId] = useState(environmentId ?? '')
  const [modules, setModules] = useState<ApplicationModule[]>([])
  const [types, setTypes] = useState<TestType[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    connectionsApi
      .list(projectId, { page: 1, limit: 100 })
      .then(({ items }) => {
        if (!current) return
        setTargets(
          items
            .filter(({ status }) => status === 'ACTIVE')
            .flatMap((connection) =>
              connection.environments
                .filter(({ status }) => status === 'ENABLED')
                .map((environment) => ({ connection, environment })),
            ),
        )
      })
      .catch((err) => {
        if (current) setError(err instanceof ApiError ? err.message : 'Failed to load the environments.')
      })
    return () => {
      current = false
    }
  }, [projectId])

  const target = targets?.find(({ environment }) => environment.id === selectedId) ?? targets?.[0]
  const isProduction = target?.environment.type === 'PRODUCTION'

  async function start() {
    if (!target) throw new ApiError('Add and enable an environment first.')
    const { id, leftOut } = await testRunsApi.start(projectId, {
      connectionId: target.connection.id,
      environmentId: target.environment.id,
      ...(testCaseIds ? { testCaseIds } : { modules, types }),
      ...(isProduction && { confirmProduction: confirmed }),
    })
    onClose()
    void navigate(`/projects/${projectId}/test-runs/${id}`, { state: { leftOut }, viewTransition: true })
  }

  return (
    <FormDialog title="Run tests" submitLabel="Run" onSubmit={start} onClose={onClose}>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {testCaseIds && <p className="muted">Runs {countTests(testCaseIds.length)}.</p>}
      {targets?.length === 0 ? (
        <p className="muted">No environment is enabled. Add one under Connections first.</p>
      ) : (
        <label className="field"><span>Environment</span>
          <select
            className="input"
            required
            disabled={!targets}
            value={target?.environment.id ?? ''}
            onChange={(e) => {
              setSelectedId(e.target.value)
              setConfirmed(false)
            }}
          >
            {!targets && <option value="">Loading…</option>}
            {targets?.map(({ connection, environment }) => (
              <option key={environment.id} value={environment.id}>
                {connection.name}: {environment.name} ({environment.baseUrl})
              </option>
            ))}
          </select>
          <span className="field-hint">Where the tests run. Its address is put in front of every path in a test.</span>
        </label>
      )}
      {!testCaseIds && (
        <>
          <p className="muted">Runs all approved tests, unless you choose modules or types.</p>
          <details>
            <summary>Choose modules and types</summary>
            <div className="stack choice-groups">
              <fieldset className="choices">
                <legend>Modules</legend>
                {MODULES.map((module) => (
                  <label className="checkbox" key={module}>
                    <input type="checkbox" checked={modules.includes(module)} onChange={() => setModules(toggle(modules, module))} />
                    <span>{module}</span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="choices">
                <legend>Test types</legend>
                {CASE_TYPES.map((type) => (
                  <label className="checkbox" key={type}>
                    <input type="checkbox" checked={types.includes(type)} onChange={() => setTypes(toggle(types, type))} />
                    <span>{TEST_TYPES[type]}</span>
                  </label>
                ))}
              </fieldset>
            </div>
          </details>
        </>
      )}
      {isProduction && (
        <label className="checkbox">
          <input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>This is a production site. I understand that these tests can change real data.</span>
        </label>
      )}
      <p className="muted">Tests click, type and send requests as written. A run has up to 50 tests and ends after 15 minutes.</p>
    </FormDialog>
  )
}
