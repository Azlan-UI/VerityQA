import type {
  LoadStats,
  PerformanceRun,
} from '../database/entities/performance-run.entity';
import type { TestResult } from '../database/entities/test-result.entity';
import { TestResultStatus } from '../database/entities/test-run.enums';

export type TestChange =
  /** Failed before and passes now. */
  | 'FIXED'
  /** Passed before and fails now. */
  | 'BROKEN'
  | 'SAME'
  /** The result differs, but one of them proves nothing. */
  | 'UNCLEAR'
  | 'ADDED'
  | 'REMOVED';

export interface ComparedTest {
  title: string;
  module: string;
  change: TestChange;
  from: TestResultStatus | null;
  to: TestResultStatus | null;
  fromDurationMs: number | null;
  toDurationMs: number | null;
  /** The test itself was changed between the runs. */
  edited: boolean;
}

type ComparableResult = Pick<
  TestResult,
  'testCaseId' | 'status' | 'durationMs' | 'snapshotJson'
>;

const IMPORTANCE: TestChange[] = [
  'BROKEN',
  'FIXED',
  'UNCLEAR',
  'ADDED',
  'REMOVED',
  'SAME',
];

/** The most important changes first. */
export function compareTests(
  from: ComparableResult[],
  to: ComparableResult[],
): ComparedTest[] {
  const left = [...from];
  const compared = to.map((after) => {
    const index = left.findIndex((before) => isSameTest(before, after));
    return compareTest(index < 0 ? null : left.splice(index, 1)[0], after);
  });
  return [...compared, ...left.map((before) => compareTest(before, null))].sort(
    (a, b) => IMPORTANCE.indexOf(a.change) - IMPORTANCE.indexOf(b.change),
  );
}

/** A deleted test case leaves only its title behind. */
function isSameTest(a: ComparableResult, b: ComparableResult): boolean {
  return a.testCaseId && b.testCaseId
    ? a.testCaseId === b.testCaseId
    : a.snapshotJson.title === b.snapshotJson.title;
}

function compareTest(
  before: ComparableResult | null,
  after: ComparableResult | null,
): ComparedTest {
  const { title, module } = (after ?? before)!.snapshotJson;
  const from = before?.status ?? null;
  const to = after?.status ?? null;
  return {
    title,
    module,
    change: !before ? 'ADDED' : !after ? 'REMOVED' : describeChange(from, to),
    from,
    to,
    fromDurationMs: before?.durationMs ?? null,
    toDurationMs: after?.durationMs ?? null,
    edited: !!before && !!after && contentOf(before) !== contentOf(after),
  };
}

const contentOf = ({ snapshotJson: { steps, assertions } }: ComparableResult) =>
  JSON.stringify([steps, assertions]);

function describeChange(
  from: TestResultStatus | null,
  to: TestResultStatus | null,
): TestChange {
  const { PASSED, FAILED } = TestResultStatus;
  if (from === to) return 'SAME';
  if (from === FAILED && to === PASSED) return 'FIXED';
  if (from === PASSED && to === FAILED) return 'BROKEN';
  return 'UNCLEAR';
}

type ComparableLoad = Pick<
  PerformanceRun,
  'type' | 'configJson' | 'resultsJson'
>;

/** Times can only be compared fairly when the load was the same. */
export function hadSameLoad(a: ComparableLoad, b: ComparableLoad): boolean {
  const loadOf = ({ type, configJson: config }: ComparableLoad) =>
    JSON.stringify([
      type,
      config.virtualUsers,
      config.requestsPerSecond,
      config.rampUpSeconds,
      config.durationSeconds,
      config.thinkTimeMs,
      config.requestsPerUser,
      config.requests.map(({ method, url, body }) => [method, url, body]),
    ]);
  return loadOf(a) === loadOf(b);
}

type Measured = Pick<LoadStats, 'p95Ms' | 'errorPercent'>;

export interface ComparedEndpoint {
  method: string;
  path: string;
  /** Null when the run did not include the endpoint. */
  from: Measured | null;
  to: Measured | null;
}

export function compareEndpoints(
  from: ComparableLoad,
  to: ComparableLoad,
): ComparedEndpoint[] {
  const compared = new Map<string, ComparedEndpoint>();
  for (const [side, run] of [
    ['to', to],
    ['from', from],
  ] as const) {
    for (const endpoint of run.resultsJson?.endpoints ?? []) {
      const { method, path, p95Ms, errorPercent } = endpoint;
      const key = `${method} ${path}`;
      const entry = compared.get(key) ?? { method, path, from: null, to: null };
      compared.set(key, { ...entry, [side]: { p95Ms, errorPercent } });
    }
  }
  return [...compared.values()];
}
