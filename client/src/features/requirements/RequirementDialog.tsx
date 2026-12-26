import { useEffect, useState } from 'react'
import { FormDialog } from '../../components/common/FormDialog'
import { ApiError, requirementsApi } from '../../lib/apiClient'
import type { ApplicationModule, ModuleEvidence, Requirement, RequirementDetails, TestType } from '../../types/api'
import { evidenceSummary, TEST_TYPES, TYPE_HINTS } from './labels'

interface RequirementDialogProps {
  projectId: string
  /** Edits this requirement; creates a new one without it. */
  requirement?: Requirement
  onClose: () => void
  onDone: (saved: RequirementDetails) => void
}

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item])

export function RequirementDialog({ projectId, requirement, onClose, onDone }: RequirementDialogProps) {
  const [description, setDescription] = useState(requirement?.description ?? '')
  const [modules, setModules] = useState<ApplicationModule[]>(requirement?.modules ?? [])
  const [testTypes, setTestTypes] = useState<TestType[]>(requirement?.testTypes ?? ['FUNCTIONAL'])
  const [known, setKnown] = useState<ModuleEvidence[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    requirementsApi
      .listModules(projectId)
      .then((list) => {
        if (current) setKnown(list)
      })
      .catch((err) => {
        if (current) setLoadError(err instanceof ApiError ? err.message : 'Failed to load modules.')
      })
    return () => {
      current = false
    }
  }, [projectId])

  const found = known?.filter(({ basis }) => basis === 'DISCOVERED').map(({ module }) => module) ?? []

  async function save() {
    if (testTypes.length === 0) throw new ApiError('Select at least one test type.')
    const payload = { description: description.trim(), modules, testTypes }
    onDone(
      requirement
        ? await requirementsApi.update(projectId, requirement.id, payload)
        : await requirementsApi.create(projectId, payload),
    )
  }

  return (
    <FormDialog
      title={requirement ? 'Edit requirement' : 'New requirement'}
      submitLabel={requirement ? 'Save' : 'Create'}
      onSubmit={save}
      onClose={onClose}
    >
      <label className="field"><span>What do you want to test?</span>
        <textarea
          className="input"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Test whether users can add products to their cart, update quantities and remove products."
          minLength={10}
          maxLength={4000}
          required
        />
        <span className="field-hint">Use your own words. Leave out passwords and other secrets.</span>
      </label>

      <fieldset className="choices">
        <legend>Modules: the parts of the site to test</legend>
        {loadError && <p className="muted">{loadError}</p>}
        {!known && !loadError && <p className="muted">Loading modules...</p>}
        {known?.map((item) => (
          <label className="checkbox" key={item.module}>
            <input
              type="checkbox"
              checked={modules.includes(item.module)}
              onChange={() => setModules((list) => toggle(list, item.module))}
            />
            <span>{item.module}<span className="field-hint" style={{ display: 'block' }}>{evidenceSummary(item)}</span></span>
          </label>
        ))}
      </fieldset>
      {found.length > 0 && (
        <div>
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={() => setModules((list) => [...new Set([...list, ...found])])}
          >
            Select everything found
          </button>
        </div>
      )}

      <fieldset className="choices">
        <legend>Test types: the questions the tests should answer</legend>
        {Object.entries(TEST_TYPES).map(([type, label]) => (
          <label className="checkbox" key={type}>
            <input
              type="checkbox"
              checked={testTypes.includes(type as TestType)}
              onChange={() => setTestTypes((list) => toggle(list, type as TestType))}
            />
            <span>{label}<span className="field-hint" style={{ display: 'block' }}>{TYPE_HINTS[type as TestType]}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="muted">If your text needs a module you didn't select, VerityQA suggests it and you decide.</p>
    </FormDialog>
  )
}
