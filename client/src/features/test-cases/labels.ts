import type {
  AssertionType,
  HttpMethod,
  StepAction,
  TestAssertion,
  TestCase,
  TestCaseAuthor,
  TestCasePriority,
  TestCaseStatus,
  TestStep,
  TestType,
} from '../../types/api'
import { TEST_TYPES } from '../requirements/labels'

export const CASE_STATUS = {
  DRAFT: { label: 'Needs review', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
} as const satisfies Record<TestCaseStatus, { label: string; tone: string }>

export const AUTHORS: Record<TestCaseAuthor, string> = {
  AI: 'AI',
  TEMPLATE: 'Template',
  DEVELOPER: 'Developer',
}

export const PRIORITIES: Record<TestCasePriority, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }

export const PRIORITY_HINTS: Record<TestCasePriority, string> = {
  HIGH: 'Users are stuck if this breaks.',
  MEDIUM: 'Important, but users can go on without it.',
  LOW: 'A small problem if this breaks.',
}

const PERFORMANCE: TestType[] = ['LOAD', 'STRESS', 'SPIKE', 'SOAK', 'CAPACITY']
/** Performance tests are set up separately. */
export const CASE_TYPES = (Object.keys(TEST_TYPES) as TestType[]).filter((type) => !PERFORMANCE.includes(type))

export const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

type Field = { label: string; placeholder: string; optional?: boolean }
type Fields<K extends string> = Partial<Record<K, Field>>

export const STEPS: Record<StepAction, { label: string; api: boolean; fields: Fields<'target' | 'value' | 'path' | 'body'> }> = {
  OPEN: { label: 'Open page', api: false, fields: { path: { label: 'Path', placeholder: '/login' } } },
  CLICK: { label: 'Click', api: false, fields: { target: { label: 'Button or link', placeholder: 'Sign in' } } },
  FILL: {
    label: 'Fill in',
    api: false,
    fields: {
      target: { label: 'Field', placeholder: 'Email' },
      value: { label: 'Text', placeholder: '{{account.username}}', optional: true },
    },
  },
  SELECT: {
    label: 'Choose',
    api: false,
    fields: { target: { label: 'List', placeholder: 'Country' }, value: { label: 'Option', placeholder: 'Pakistan' } },
  },
  CHECK: { label: 'Tick', api: false, fields: { target: { label: 'Checkbox', placeholder: 'Remember me' } } },
  REQUEST: {
    label: 'Send request',
    api: true,
    fields: {
      path: { label: 'Path', placeholder: '/api/cart' },
      body: { label: 'JSON body', placeholder: '{"productId": 1}', optional: true },
    },
  },
}

export const CHECKS: Record<AssertionType, { label: string; api: boolean; fields: Fields<'target' | 'value'> }> = {
  TEXT_VISIBLE: { label: 'Page shows', api: false, fields: { value: { label: 'Text', placeholder: 'Welcome back' } } },
  TEXT_NOT_VISIBLE: { label: 'Page does not show', api: false, fields: { value: { label: 'Text', placeholder: 'Error' } } },
  URL_CONTAINS: { label: 'Address contains', api: false, fields: { value: { label: 'Text', placeholder: '/dashboard' } } },
  TITLE_CONTAINS: { label: 'Title contains', api: false, fields: { value: { label: 'Text', placeholder: 'Dashboard' } } },
  ACCESSIBLE: { label: 'No accessibility problems', api: false, fields: {} },
  STATUS_IS: { label: 'Status is', api: true, fields: { value: { label: 'Status', placeholder: '200 or 4xx' } } },
  BODY_HAS: { label: 'Response has field', api: true, fields: { target: { label: 'Field', placeholder: 'items.0.name' } } },
  BODY_EQUALS: {
    label: 'Response field equals',
    api: true,
    fields: {
      target: { label: 'Field', placeholder: 'items.0.name' },
      value: { label: 'Value', placeholder: 'Shoes' },
    },
  },
  RESPONDS_WITHIN_MS: {
    label: 'Responds within (ms)',
    api: true,
    fields: { value: { label: 'Milliseconds', placeholder: '500' } },
  },
}

export const isApiCase = ({ stepsJson, type }: Pick<TestCase, 'stepsJson' | 'type'>) =>
  stepsJson.length > 0 ? stepsJson[0].action === 'REQUEST' : type === 'API'

export function describeStep({ action, target, value, method, path }: TestStep): string {
  switch (action) {
    case 'OPEN':
      return `Open ${path}`
    case 'FILL':
      return value ? `Fill in "${target}" with "${value}"` : `Leave "${target}" empty`
    case 'SELECT':
      return `Choose "${value}" in "${target}"`
    case 'REQUEST':
      return `${method} ${path}`
    default:
      return `${STEPS[action].label} "${target}"`
  }
}

export function describeCheck({ type, target, value }: TestAssertion): string {
  switch (type) {
    case 'ACCESSIBLE':
      return CHECKS.ACCESSIBLE.label
    case 'STATUS_IS':
      return `Status is ${value}`
    case 'BODY_HAS':
      return `Response has "${target}"`
    case 'BODY_EQUALS':
      return `Response field "${target}" equals "${value}"`
    case 'RESPONDS_WITHIN_MS':
      return `Responds within ${value} ms`
    default:
      return `${CHECKS[type].label} "${value}"`
  }
}
