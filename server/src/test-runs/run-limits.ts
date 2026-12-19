/** Owner decision 2026-12-19 (spec §20 items 5, 13 and 22). */
export const RUN_LIMITS = {
  maxTests: 50,
  testTimeoutMs: 60_000,
  runTimeoutMs: 15 * 60_000,
  /** Only for technical problems, never for a failed check. */
  technicalRetries: 1,
  /** How long a step waits for its control, and an action for its effect. */
  stepTimeoutMs: 10_000,
  /** How long a check waits for the page to catch up. */
  checkTimeoutMs: 5_000,
  navigationTimeoutMs: 30_000,
  maxDownloadBytes: 50 * 1024 * 1024,
} as const;
