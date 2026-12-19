import type { DriverContext } from './driver';
import { TestProblem } from './test-problem';

const LOST =
  /ERR_(CONNECTION|EMPTY_RESPONSE|NETWORK|SOCKET|TUNNEL|PROXY|TIMED_OUT|HTTP2|QUIC)|ECONN|EPIPE|socket (hang up|disconnected)|crashed|has been closed/i;

/** Explains why a page or an API could not be reached. */
export function connectionProblem(
  error: unknown,
  url: string,
  { blockedHosts, redactor }: DriverContext,
): TestProblem {
  if (error instanceof TestProblem) return error;
  const message = error instanceof Error ? error.message : String(error);
  const refused = blockedHosts.get(new URL(url).hostname);
  if (refused) return new TestProblem(refused);
  const address = redactor.url(url);
  if (/timeout|timed out/i.test(message) && !LOST.test(message)) {
    return new TestProblem(`${address} did not answer in time`);
  }
  const code = /net::(ERR_\w+)/.exec(message)?.[1];
  return new TestProblem(
    `${address} could not be reached${code ? ` (${code})` : ''}`,
    LOST.test(message),
  );
}
