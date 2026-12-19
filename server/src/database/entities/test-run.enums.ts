export enum TestRunStatus {
  QUEUED = 'QUEUED',
  PREPARING = 'PREPARING',
  RUNNING = 'RUNNING',
  /** Every test passed. */
  PASSED = 'PASSED',
  /** At least one test failed and none passed. */
  FAILED = 'FAILED',
  /** Some tests passed and others did not. */
  PARTIAL = 'PARTIAL',
  CANCELLED = 'CANCELLED',
  /** A technical problem: the run stopped, or no test could be completed. */
  ERROR = 'ERROR',
}

export enum TestResultStatus {
  PASSED = 'PASSED',
  /** A check was wrong. */
  FAILED = 'FAILED',
  /** The test could not start. */
  BLOCKED = 'BLOCKED',
  /** Never started, because the run ended first. */
  SKIPPED = 'SKIPPED',
  /** The test started but could not finish, so nothing is proven. */
  INCONCLUSIVE = 'INCONCLUSIVE',
}

export enum EvidenceKind {
  SCREENSHOT = 'SCREENSHOT',
  TRACE = 'TRACE',
  LOG = 'LOG',
  /** The raw output of a performance run. */
  METRICS = 'METRICS',
}
