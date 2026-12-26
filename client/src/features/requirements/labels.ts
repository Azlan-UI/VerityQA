import type { ApplicationModule, ModuleEvidence, Requirement, TestType } from '../../types/api'

export const MODULES: ApplicationModule[] = [
  'Authentication',
  'User Management',
  'Profile Management',
  'Product Catalog',
  'Search',
  'Shopping Cart',
  'Checkout',
  'Payments',
  'Orders',
  'Admin',
  'Support',
]

export const TEST_TYPES: Record<TestType, string> = {
  FUNCTIONAL: 'Functional',
  API: 'API',
  NEGATIVE: 'Negative',
  EDGE_CASE: 'Edge case',
  INTEGRATION: 'Integration',
  REGRESSION: 'Regression',
  BROWSER_UI: 'Browser/UI',
  ACCESSIBILITY: 'Accessibility',
  LOAD: 'Load',
  STRESS: 'Stress',
  SPIKE: 'Spike',
  SOAK: 'Soak',
  CAPACITY: 'Capacity',
}

export const TYPE_HINTS: Record<TestType, string> = {
  FUNCTIONAL: 'Does the feature do what it should?',
  API: 'Does the API answer correctly?',
  NEGATIVE: 'Is wrong or missing input refused?',
  EDGE_CASE: 'Do unusual values work, such as 0 or a very long text?',
  INTEGRATION: 'Do several parts work together?',
  REGRESSION: 'Does an old feature still work after a change?',
  BROWSER_UI: 'Does the page show and behave correctly?',
  ACCESSIBILITY: 'Can people with disabilities use the page?',
  LOAD: 'Does it stay fast with the usual number of users?',
  STRESS: 'What happens when there are more and more users?',
  SPIKE: 'Does it survive a sudden rush of users?',
  SOAK: 'Does it stay fast over a longer time?',
  CAPACITY: 'How many users can it take before it is too slow?',
}

export function statusOf({ status, suggestedModules }: Requirement) {
  if (status === 'APPROVED') return { label: 'Approved', tone: 'success' } as const
  if (status === 'ARCHIVED') return { label: 'Archived', tone: 'neutral' } as const
  return suggestedModules.length > 0
    ? ({ label: 'Needs a decision', tone: 'warning' } as const)
    : ({ label: 'Ready to approve', tone: 'neutral' } as const)
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export function evidenceSummary({ pageCount, endpointCount }: ModuleEvidence) {
  const parts = [
    pageCount > 0 && count(pageCount, 'page'),
    endpointCount > 0 && count(endpointCount, 'API endpoint'),
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : 'Nothing found'
}
