export const DISCOVERY_QUEUE = 'discovery';

/** Everything else is read from the database when the job starts. */
export interface DiscoveryJob {
  runId: string;
}
