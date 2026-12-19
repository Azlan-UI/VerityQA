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
