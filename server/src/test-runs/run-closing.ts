import { EntityManager, In, IsNull } from 'typeorm';
import { TestResult } from '../database/entities/test-result.entity';
import {
  TestRun,
  type TestRunSummary,
} from '../database/entities/test-run.entity';
import {
  TestResultStatus,
  TestRunStatus,
} from '../database/entities/test-run.enums';

export const ACTIVE_STATUSES = [
  TestRunStatus.QUEUED,
  TestRunStatus.PREPARING,
  TestRunStatus.RUNNING,
];
export const ACTIVE = In(ACTIVE_STATUSES);

/** The status of a run whose tests have all ended. */
export function decideStatus(summary: TestRunSummary): TestRunStatus {
  const { passed, failed, blocked, skipped, inconclusive } = summary;
  if (passed > 0) {
    return failed + blocked + skipped + inconclusive === 0
      ? TestRunStatus.PASSED
      : TestRunStatus.PARTIAL;
  }
  // Without a single verdict, nothing is known about the application.
  return failed > 0 ? TestRunStatus.FAILED : TestRunStatus.ERROR;
}

export interface Closing {
  /** Decided from the results if left out. */
  status?: TestRunStatus;
  /** Safe to show. */
  errorSummary?: string;
  /** Why the tests that are left did not run. */
  skipReason: string;
}

/** Ends a run that the caller has locked. */
export async function closeRun(
  manager: EntityManager,
  run: TestRun,
  { status, errorSummary, skipReason }: Closing,
): Promise<void> {
  await manager.update(
    TestResult,
    { testRunId: run.id, status: IsNull() },
    { status: TestResultStatus.SKIPPED, errorSummary: skipReason },
  );
  const results = await manager.find(TestResult, {
    select: { id: true, status: true },
    where: { testRunId: run.id },
  });
  const count = (wanted: TestResultStatus) =>
    results.filter((result) => result.status === wanted).length;
  const summary = {
    passed: count(TestResultStatus.PASSED),
    failed: count(TestResultStatus.FAILED),
    blocked: count(TestResultStatus.BLOCKED),
    skipped: count(TestResultStatus.SKIPPED),
    inconclusive: count(TestResultStatus.INCONCLUSIVE),
  };
  run.summaryJson = summary;
  run.status = status ?? decideStatus(summary);
  run.errorSummary =
    errorSummary?.slice(0, 500) ??
    (run.status === TestRunStatus.ERROR
      ? 'No test could be completed. The results say why.'
      : null);
  run.completedAt = new Date();
  await manager.save(run);
}
