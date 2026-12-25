/** The parts of a project, in the order in which people usually work through them. */
export const PROJECT_SECTIONS = [
  { path: 'connections', label: 'Connections', hint: 'Add the website or API to test, and its address.' },
  { path: 'discovery', label: 'Discovery', hint: 'Let VerityQA find the pages, forms and API calls of a website.' },
  { path: 'api-endpoints', label: 'API endpoints', hint: 'See the API calls that were found, or import them from Postman or OpenAPI.' },
  { path: 'requirements', label: 'Requirements', hint: 'Describe what to test, and get test cases drafted for you.' },
  { path: 'test-cases', label: 'Test cases', hint: 'Write tests yourself, and approve the ones that may run.' },
  { path: 'test-runs', label: 'Test runs', hint: 'Run approved tests and see what happened.' },
  { path: 'performance-runs', label: 'Performance', hint: 'Measure how an API behaves under load. Needs verified ownership.' },
  { path: 'report', label: 'Report', hint: 'See the state of the project, compare runs and export results.' },
]
