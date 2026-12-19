export const DISCOVERY_QUEUE = 'discovery';
export const PLANNING_QUEUE = 'planning';

/** Everything else is read from the database when the job starts. */
export interface DiscoveryJob {
  runId: string;
}

export interface PlanningJob {
  runId: string;
}
