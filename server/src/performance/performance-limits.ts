/** Owner decision 2026-12-19 (spec §20 items 27, 33 and 35). */
export const PERFORMANCE_LIMITS = {
  maxUsers: 50,
  maxRequestsPerSecond: 50,
  /** Ramp-up included. */
  maxSeconds: 5 * 60,
  maxSoakSeconds: 15 * 60,
  /** A shorter step has too few requests to judge. */
  minStepSeconds: 10,
  /** Endpoints in the sequence that every user goes through. */
  maxRequests: 10,
  requestTimeoutMs: 10_000,
  maxDownloadBytes: 2 * 1024 * 1024 * 1024,
  /** What the load generator itself may use. */
  cpus: 2,
  memoryMb: 512,
} as const;

/** The pass mark, unless the developer chooses another. */
export const DEFAULT_THRESHOLDS = { p95Ms: 1000, maxErrorPercent: 1 } as const;
