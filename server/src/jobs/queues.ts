export const DISCOVERY_QUEUE = 'discovery';
export const PLANNING_QUEUE = 'planning';
export const TEST_RUN_QUEUE = 'test-runs';
export const PERFORMANCE_QUEUE = 'performance-runs';
export const ANALYSIS_QUEUE = 'failure-analysis';

/** Everything else is read from the database when the job starts. */
export interface DiscoveryJob {
  runId: string;
}

export interface PlanningJob {
  runId: string;
}

export interface TestRunJob {
  runId: string;
}

export interface PerformanceJob {
  runId: string;
}

export interface AnalysisJob {
  subject: 'TestResult' | 'PerformanceRun';
  id: string;
}
