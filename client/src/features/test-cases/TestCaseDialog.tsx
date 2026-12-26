import { useState, type ReactNode } from 'react'
import { FormDialog } from '../../components/common/FormDialog'
import { testCasesApi } from '../../lib/apiClient'
import type {
  ApplicationModule,
  AssertionType,
  HttpMethod,
  StepAction,
  TestAssertion,
  TestCase,
  TestCaseDetails,
  TestCasePriority,
  TestInput,
  TestStep,
  TestType,
} from '../../types/api'
import { MODULES, TEST_TYPES, TYPE_HINTS } from '../requirements/labels'
import { CASE_TYPES, CHECKS, isApiCase, METHODS, PRIORITIES, PRIORITY_HINTS, STEPS } from './labels'

interface TestCaseDialogProps {
  projectId: string
  /** Links a new test case to this requirement. */
  requirementId?: string
  /** The modules to choose from; all of them by default. */
  modules?: ApplicationModule[]
  /** Edits this test case; creates a new one without it. */
  testCase?: TestCase
  onClose: () => void
  onDone: (saved: TestCaseDetails) => void
}

/** Rows need a stable key, because they can be removed from the middle. */
type Row<T> = T & { key: number }
let lastKey = 0
const row = <T,>(item: T): Row<T> => ({ ...item, key: ++lastKey })

const newStep = (api: boolean): TestStep => (api ? { action: 'REQUEST', method: 'GET' } : { action: 'CLICK' })
const newCheck = (api: boolean): TestAssertion => ({ type: api ? 'STATUS_IS' : 'TEXT_VISIBLE' })
const namesOf = <T extends string>(all: Record<T, { label: string; api: boolean }>, api: boolean) =>
  (Object.keys(all) as T[]).filter((name) => all[name].api === api)
const withoutKey = <T extends { key: number }>({ key: _key, ...item }: T) => item

function RowList({ title, hint, addLabel, onAdd, children }: {
  title: string
  hint?: string
  addLabel: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <fieldset className="row-list">
      <legend>{title}</legend>
      {children}
      <div><button type="button" className="button button--secondary button--sm" onClick={onAdd}>{addLabel}</button></div>
      {hint && <span className="field-hint">{hint}</span>}
    </fieldset>
  )
}

export function TestCaseDialog({ projectId, requirementId, modules = MODULES, testCase, onClose, onDone }: TestCaseDialogProps) {
  const [title, setTitle] = useState(testCase?.title ?? '')
  const [description, setDescription] = useState(testCase?.description ?? '')
  const [module, setModule] = useState<ApplicationModule>(testCase?.module ?? modules[0])
  const [type, setType] = useState<TestType>(testCase?.type ?? 'FUNCTIONAL')
  const [priority, setPriority] = useState<TestCasePriority>(testCase?.priority ?? 'MEDIUM')
  const [preconditions, setPreconditions] = useState(testCase?.preconditionsJson.join('\n') ?? '')
  const [expectedResult, setExpectedResult] = useState(testCase?.expectedResult ?? '')
  const [api, setApi] = useState(testCase ? isApiCase(testCase) : false)
  const [steps, setSteps] = useState<Row<TestStep>[]>(() =>
    (testCase?.stepsJson ?? [{ action: 'OPEN' } as TestStep]).map(row),
  )
  const [checks, setChecks] = useState<Row<TestAssertion>[]>(() => (testCase?.assertionsJson ?? [newCheck(false)]).map(row))
  const [inputs, setInputs] = useState<Row<TestInput>[]>(() => (testCase?.inputDataJson ?? []).map(row))

  const patch = <T,>(setRows: (update: (rows: Row<T>[]) => Row<T>[]) => void, key: number, changes: Partial<T>) =>
    setRows((rows) => rows.map((item) => (item.key === key ? { ...item, ...changes } : item)))
  const removeButton = (label: string, onClick: () => void) => (
    <button type="button" className="button button--secondary button--sm" aria-label={label} onClick={onClick}>Remove</button>
  )

  function switchKind(next: boolean) {
    setApi(next)
    setSteps([row(next ? newStep(true) : ({ action: 'OPEN' } as TestStep))])
    setChecks([row(newCheck(next))])
  }

  async function save() {
    const payload = {
      title: title.trim(),
      description: description.trim(),
      module,
      type,
      priority,
      preconditions: preconditions.split('\n').map((line) => line.trim()).filter(Boolean),
      expectedResult: expectedResult.trim(),
      inputData: inputs.map(withoutKey),
      steps: steps.map(withoutKey).map((step) => ({ ...step, body: step.body?.trim() || undefined })),
      assertions: checks.map(withoutKey),
    }
    onDone(
      testCase
        ? await testCasesApi.update(testCase.id, payload)
        : await testCasesApi.create(projectId, { ...payload, requirementId }),
    )
  }

  return (
    <FormDialog
      title={testCase ? 'Edit test case' : 'New test case'}
      submitLabel={testCase ? 'Save' : 'Create'}
      wide
      onSubmit={save}
      onClose={onClose}
    >
      {testCase && testCase.status !== 'DRAFT' && (
        <p className="muted">After you save, this test case needs a new review.</p>
      )}
      <label className="field"><span>Title</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={200} required />
        <span className="field-hint">What the test proves, in one sentence, such as "A user can sign in".</span>
      </label>
      <label className="field"><span>Description (optional)</span>
        <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        <span className="field-hint">Why this test matters, or anything a teammate should know.</span>
      </label>
      <div className="form-row">
        <label className="field"><span>Module</span>
          <select className="input" value={module} onChange={(e) => setModule(e.target.value as ApplicationModule)}>
            {modules.map((name) => <option key={name}>{name}</option>)}
          </select>
          <span className="field-hint">The part of the site it tests. Choose the closest one.</span>
        </label>
        <label className="field"><span>Test type</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as TestType)}>
            {CASE_TYPES.map((name) => <option key={name} value={name}>{TEST_TYPES[name]}</option>)}
          </select>
          <span className="field-hint">{TYPE_HINTS[type]}</span>
        </label>
        <label className="field"><span>Priority</span>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as TestCasePriority)}>
            {Object.entries(PRIORITIES).map(([name, label]) => <option key={name} value={name}>{label}</option>)}
          </select>
          <span className="field-hint">{PRIORITY_HINTS[priority]}</span>
        </label>
        <label className="field"><span>Runs as</span>
          <select className="input" value={api ? 'api' : 'browser'} onChange={(e) => switchKind(e.target.value === 'api')}>
            <option value="browser">Browser test</option>
            <option value="api">API test</option>
          </select>
          <span className="field-hint">{api ? 'Sends requests straight to the API, without a page.' : 'Opens the site in a real browser and uses it like a person.'}</span>
        </label>
      </div>
      <label className="field"><span>Before the test (optional, one per line)</span>
        <textarea className="input" rows={2} value={preconditions} onChange={(e) => setPreconditions(e.target.value)} placeholder="The cart is empty" />
        <span className="field-hint">What must already be true. This is a note for people and does not run.</span>
      </label>

      <RowList
        title="Steps"
        addLabel="Add step"
        hint={api
          ? 'The requests to send, in order. Enter only the path, such as /api/products, and a JSON body if the request needs one.'
          : 'What to do, in order. Start with Open page and a path such as /login. For the rest, use the names people see on the page, such as the text on a button.'}
        onAdd={() => setSteps((rows) => [...rows, row(newStep(api))])}
      >
        {steps.map((step, index) => {
          const label = `Step ${index + 1}`
          return (
            <div className="edit-row" key={step.key}>
              {api ? (
                <select className="input" aria-label={`${label} method`} value={step.method} onChange={(e) => patch(setSteps, step.key, { method: e.target.value as HttpMethod })}>
                  {METHODS.map((method) => <option key={method}>{method}</option>)}
                </select>
              ) : (
                <select className="input" aria-label={`${label} action`} value={step.action} onChange={(e) => patch(setSteps, step.key, { action: e.target.value as StepAction })}>
                  {namesOf(STEPS, false).map((action) => <option key={action} value={action}>{STEPS[action].label}</option>)}
                </select>
              )}
              {(['path', 'target', 'value', 'body'] as const).map((name) => {
                const field = STEPS[step.action].fields[name]
                return field && (
                  <input
                    key={name}
                    className="input"
                    aria-label={`${label} ${field.label}`}
                    placeholder={field.placeholder}
                    value={step[name] ?? ''}
                    onChange={(e) => patch(setSteps, step.key, { [name]: e.target.value })}
                    required={!field.optional}
                  />
                )
              })}
              {removeButton(`Remove step ${index + 1}`, () => setSteps((rows) => rows.filter(({ key }) => key !== step.key)))}
            </div>
          )
        })}
      </RowList>

      <RowList
        title="Checks"
        addLabel="Add check"
        hint={api
          ? 'What the last answer must contain. Status 200 means success, 401 not signed in, 404 not found. Name a field inside a list by its number, such as items.0.name.'
          : 'What must be true after the last step. The test passes only if every check is.'}
        onAdd={() => setChecks((rows) => [...rows, row(newCheck(api))])}
      >
        {checks.map((check, index) => {
          const label = `Check ${index + 1}`
          return (
            <div className="edit-row" key={check.key}>
              <select className="input" aria-label={`${label} type`} value={check.type} onChange={(e) => patch(setChecks, check.key, { type: e.target.value as AssertionType })}>
                {namesOf(CHECKS, api).map((name) => <option key={name} value={name}>{CHECKS[name].label}</option>)}
              </select>
              {(['target', 'value'] as const).map((name) => {
                const field = CHECKS[check.type].fields[name]
                return field && (
                  <input
                    key={name}
                    className="input"
                    aria-label={`${label} ${field.label}`}
                    placeholder={field.placeholder}
                    value={check[name] ?? ''}
                    onChange={(e) => patch(setChecks, check.key, { [name]: e.target.value })}
                    required
                  />
                )
              })}
              {removeButton(`Remove check ${index + 1}`, () => setChecks((rows) => rows.filter(({ key }) => key !== check.key)))}
            </div>
          )
        })}
      </RowList>

      <RowList
        title="Input values (optional)"
        addLabel="Add value"
        hint="Values you use more than once. Use a value in a step as {{name}}. For sign-ins, use {{account.username}} and {{account.password}} from the environment's test account, and never type a real password here."
        onAdd={() => setInputs((rows) => [...rows, row({ name: '', value: '' })])}
      >
        {inputs.map((input, index) => (
          <div className="edit-row" key={input.key}>
            <input className="input" aria-label={`Value ${index + 1} name`} placeholder="name" value={input.name} pattern="[A-Za-z][A-Za-z0-9_\-]*" maxLength={60} onChange={(e) => patch(setInputs, input.key, { name: e.target.value })} required />
            <input className="input" aria-label={`Value ${index + 1}`} placeholder="value" value={input.value} maxLength={1000} onChange={(e) => patch(setInputs, input.key, { value: e.target.value })} />
            {removeButton(`Remove value ${index + 1}`, () => setInputs((rows) => rows.filter(({ key }) => key !== input.key)))}
          </div>
        ))}
      </RowList>

      <label className="field"><span>Expected result (optional)</span>
        <textarea className="input" rows={2} value={expectedResult} onChange={(e) => setExpectedResult(e.target.value)} maxLength={2000} />
        <span className="field-hint">What should happen, in plain words. Only the checks decide whether the test passes.</span>
      </label>
    </FormDialog>
  )
}
