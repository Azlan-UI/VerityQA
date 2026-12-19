/** How the load changes during a run. */
export enum PerformanceType {
  /** Rises to the expected number of users and stays there. */
  LOAD = 'LOAD',
  /** Rises in large steps to find where the application struggles. */
  STRESS = 'STRESS',
  /** Jumps from a few users to many, and back. */
  SPIKE = 'SPIKE',
  /** Like LOAD, but for longer. */
  SOAK = 'SOAK',
  /** Rises in small steps to find the highest load that is still good. */
  CAPACITY = 'CAPACITY',
}

export enum PerformanceRunStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  /** The pass mark was met at every load. */
  PASSED = 'PASSED',
  /** The pass mark was missed at one load or more. */
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  /** A technical problem, so nothing is known about the application. */
  ERROR = 'ERROR',
}
