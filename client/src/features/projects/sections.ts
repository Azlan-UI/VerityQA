import type { Room } from '../../components/visuals/House'

/**
 * The parts of a project, in the order in which people usually work through them.
 * The first four gather what there is to know; the others test it and tell the result.
 */
export const PROJECT_SECTIONS: Room[] = [
  { path: 'connections', entrance: 'window', label: 'Connections', hint: 'Add the website or API to test, and its address.' },
  { path: 'discovery', entrance: 'window', label: 'Discovery', hint: 'Let VerityQA find the pages, forms and API calls of a website.' },
  { path: 'api-endpoints', entrance: 'window', label: 'API endpoints', hint: 'See the API calls that were found, or import them from Postman or OpenAPI.' },
  { path: 'requirements', entrance: 'window', label: 'Requirements', hint: 'Describe what to test, and get test cases drafted for you.' },
  { path: 'test-cases', entrance: 'door', label: 'Test cases', hint: 'Write tests yourself, and approve the ones that may run.' },
  { path: 'test-runs', entrance: 'door', label: 'Test runs', hint: 'Run approved tests and see what happened.' },
  { path: 'performance-runs', entrance: 'door', label: 'Performance', hint: 'Measure how an API behaves under load. Needs verified ownership.' },
  { path: 'report', entrance: 'door', label: 'Report', hint: 'See the state of the project, compare runs and export results.' },
]
