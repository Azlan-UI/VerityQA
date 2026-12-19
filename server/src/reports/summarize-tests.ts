import { pathMatches } from '../common/endpoint-path';
import type { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import type { PerformanceRun } from '../database/entities/performance-run.entity';
import { StepAction } from '../database/entities/test-case.enums';
import { TestResultStatus } from '../database/entities/test-run.enums';
import type { LatestTest } from './report-queries';

type Endpoint = Pick<ApiEndpoint, 'method' | 'path'>;

/** `approved` is always the sum of the others. */
export interface TestCounts {
  approved: number;
  passed: number;
  failed: number;
  blocked: number;
  inconclusive: number;
  notRun: number;
}

export interface ModuleCounts extends TestCounts {
  module: LatestTest['module'];
}

export interface EndpointHealth extends Endpoint {
  passed: number;
  failed: number;
  /** Blocked or inconclusive, so nothing is proven. */
  unclear: number;
  /** From the newest performance run that included the endpoint. */
  performance: {
    runId: string;
    testedAt: Date;
    p95Ms: number | null;
    errorPercent: number;
    passed: boolean;
  } | null;
}

export function countTests(tests: Pick<LatestTest, 'status'>[]): TestCounts {
  const count = (wanted: LatestTest['status']) =>
    tests.filter(({ status }) => status === wanted).length;
  return {
    approved: tests.length,
    passed: count(TestResultStatus.PASSED),
    failed: count(TestResultStatus.FAILED),
    blocked: count(TestResultStatus.BLOCKED),
    inconclusive: count(TestResultStatus.INCONCLUSIVE),
    notRun: count(null),
  };
}

export function countByModule(
  tests: Pick<LatestTest, 'status' | 'module'>[],
): ModuleCounts[] {
  const modules = [...new Set(tests.map(({ module }) => module))];
  return modules.map((module) => ({
    module,
    ...countTests(tests.filter((test) => test.module === module)),
  }));
}

/**
 * What is known about each endpoint. Endpoints without any result are left
 * out. `runs` must be sorted with the newest first.
 */
export function describeEndpoints(
  endpoints: Endpoint[],
  tests: Pick<
    LatestTest,
    'status' | 'steps' | 'endpointMethod' | 'endpointPath'
  >[],
  runs: Pick<PerformanceRun, 'id' | 'createdAt' | 'resultsJson'>[],
): EndpointHealth[] {
  const health = new Map<string, EndpointHealth>();
  const entryOf = ({ method, path }: Endpoint) => {
    const key = `${method} ${path}`;
    const entry = health.get(key) ?? {
      method,
      path,
      passed: 0,
      failed: 0,
      unclear: 0,
      performance: null,
    };
    health.set(key, entry);
    return entry;
  };
  for (const test of tests) {
    const endpoint = test.status && findTestedEndpoint(test, endpoints);
    if (!endpoint) continue;
    const entry = entryOf(endpoint);
    if (test.status === TestResultStatus.PASSED) entry.passed += 1;
    else if (test.status === TestResultStatus.FAILED) entry.failed += 1;
    else entry.unclear += 1;
  }
  for (const { id, createdAt, resultsJson } of runs) {
    for (const measured of resultsJson?.endpoints ?? []) {
      const entry = entryOf(measured);
      entry.performance ??= {
        runId: id,
        testedAt: createdAt,
        p95Ms: measured.p95Ms,
        errorPercent: measured.errorPercent,
        passed: measured.steps.every(({ passed }) => passed),
      };
    }
  }
  return [...health.values()].sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
  );
}

/** The checks of an API test are about its last request. */
function findTestedEndpoint(
  {
    endpointMethod,
    endpointPath,
    steps,
  }: Pick<LatestTest, 'steps' | 'endpointMethod' | 'endpointPath'>,
  endpoints: Endpoint[],
): Endpoint | undefined {
  if (endpointMethod && endpointPath) {
    return { method: endpointMethod, path: endpointPath };
  }
  const last = steps.at(-1);
  if (last?.action !== StepAction.REQUEST || !last.path) return undefined;
  const path = last.path.split(/[?#]/)[0];
  return endpoints.find(
    (endpoint) =>
      endpoint.method === last.method && pathMatches(endpoint.path, path),
  );
}
