import type { LaunchOptions } from 'playwright';
import { SENSITIVE_KEY_PATTERN } from './sensitive-keys';

/**
 * For every browser that opens a tested site, which may be hostile. Chromium's
 * own sandbox needs rights that a Linux container does not give; there, the
 * worker's container is the wall.
 */
export const browserOptions = (): LaunchOptions => ({
  headless: true,
  chromiumSandbox: process.platform !== 'linux',
  // Playwright would pass on the worker's own secrets.
  env: Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !SENSITIVE_KEY_PATTERN.test(entry[0]),
    ),
  ),
  args: [
    // The browser itself must not look up or contact anything.
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  ],
});
