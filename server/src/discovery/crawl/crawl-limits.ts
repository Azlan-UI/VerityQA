import type { DiscoveryLimits } from '../../database/entities/discovery-run.entity';

/**
 * Owner decision 2026-12-19 (spec §20 item 13). A request may lower the page
 * and depth limits but never raise them.
 */
export const DISCOVERY_LIMITS: DiscoveryLimits = {
  maxPages: 50,
  maxDepth: 3,
  requestIntervalMs: 1000,
  maxDurationMs: 10 * 60 * 1000,
  pageTimeoutMs: 30 * 1000,
  pageRetries: 1,
  maxDownloadBytes: 200 * 1024 * 1024,
};
