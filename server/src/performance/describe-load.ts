import type {
  LoadStats,
  PerformanceRun,
} from '../database/entities/performance-run.entity';

/** Describes a load test for the AI model. */
export function describeLoad(run: PerformanceRun): string {
  const { configJson: config, resultsJson: results } = run;
  const { p95Ms, maxErrorPercent } = config.thresholds;
  const steps = results?.steps ?? [];
  const lines = [
    `A ${run.type.toLowerCase()} test with up to ${config.virtualUsers} simulated users.`,
    `Pass mark: 95% of the requests under ${p95Ms} ms and fewer than ${maxErrorPercent}% errors.`,
    `The test itself sends at most ${config.requestsPerSecond} requests per second.`,
    ...steps.map(
      (step) =>
        `With ${step.users} users: ${stats(step)}: ${step.passed ? 'passed' : 'MISSED'}`,
    ),
    ...(results?.endpoints ?? []).flatMap((endpoint) => [
      `${endpoint.method} ${endpoint.path}: ${stats(endpoint)}`,
      ...endpoint.steps.map(
        (step, index) =>
          `  with ${steps[index].users} users: p95 ${step.p95Ms ?? '-'} ms, ${step.errorPercent}% errors`,
      ),
    ]),
    results?.stoppedEarly && `Ended early: ${results.stoppedEarly}.`,
    `Result: ${run.status}.`,
  ];
  return lines.filter(Boolean).join('\n');
}

const stats = (item: LoadStats) =>
  `${item.requests} requests, ${item.requestsPerSecond} per second, median ${item.p50Ms ?? '-'} ms, p95 ${item.p95Ms ?? '-'} ms, ${item.errorPercent}% errors, ${item.timeouts} timeouts`;
