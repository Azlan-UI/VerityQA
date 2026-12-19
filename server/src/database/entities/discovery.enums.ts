export enum DiscoveryRunStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum DiscoveredPageStatus {
  ACCESSIBLE = 'ACCESSIBLE',
  /** Needs a sign-in, so its content was not seen. */
  PROTECTED = 'PROTECTED',
  REDIRECTED = 'REDIRECTED',
  /** An error response, a timeout or a failed load. */
  INACCESSIBLE = 'INACCESSIBLE',
}
