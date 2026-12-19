import type {
  LoadStats,
  PerformanceRun,
} from '../database/entities/performance-run.entity';
import type { TestResult } from '../database/entities/test-result.entity';
import type { TestRun } from '../database/entities/test-run.entity';
import { toCsv } from './csv';
import type { LatestTest, ReportEnvironment } from './report-queries';

const NOT_RUN = 'NOT_RUN';

export const testsToCsv = (
  tests: LatestTest[],
  environment: ReportEnvironment | null,
) =>
  toCsv(
    [
      'Test',
      'Module',
      'Type',
      'Priority',
      'Environment',
      'Newest result',
      'Problem',
      'Duration (ms)',
      'Tested at (UTC)',
    ],
    tests.map((test) => [
      test.title,
      test.module,
      test.type,
      test.priority,
      environment?.name,
      test.status ?? NOT_RUN,
      test.errorSummary,
      test.durationMs,
      test.testedAt?.toISOString(),
    ]),
  );

export const testRunToCsv = (run: TestRun, results: TestResult[]) =>
  toCsv(
    [
      'Test',
      'Module',
      'Type',
      'Priority',
      'Environment',
      'Result',
      'Problem',
      'Duration (ms)',
      'Attempts',
      'Started at (UTC)',
    ],
    results.map(({ snapshotJson: test, ...result }) => [
      test.title,
      test.module,
      test.type,
      test.priority,
      run.configJson.environmentName,
      result.status ?? NOT_RUN,
      result.errorSummary,
      result.durationMs,
      result.attempts,
      result.startedAt?.toISOString(),
    ]),
  );

export function performanceRunToCsv({ resultsJson }: PerformanceRun): string {
  const toRow = (
    part: string,
    name: string,
    users: number | null,
    stats: LoadStats,
  ) => [
    part,
    name,
    users,
    stats.requests,
    stats.failed,
    stats.errorPercent,
    stats.requestsPerSecond,
    stats.averageMs,
    stats.p50Ms,
    stats.p90Ms,
    stats.p95Ms,
    stats.p99Ms,
    stats.maxMs,
  ];
  return toCsv(
    [
      'Part',
      'Name',
      'Users',
      'Requests',
      'Failed',
      'Failed (%)',
      'Requests per second',
      'Average (ms)',
      'p50 (ms)',
      'p90 (ms)',
      'p95 (ms)',
      'p99 (ms)',
      'Slowest (ms)',
    ],
    resultsJson
      ? [
          toRow('Total', 'Whole run', null, resultsJson.totals),
          ...resultsJson.steps.map((step) =>
            toRow(
              'Step',
              `Second ${step.fromSecond} to ${step.toSecond}`,
              step.users,
              step,
            ),
          ),
          ...resultsJson.endpoints.map((endpoint) =>
            toRow(
              'Endpoint',
              `${endpoint.method} ${endpoint.path}`,
              null,
              endpoint,
            ),
          ),
        ]
      : [],
  );
}
