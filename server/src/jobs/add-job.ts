import type { Queue } from 'bullmq';
import { withTimeout } from '../common/with-timeout';

const QUEUE_TIMEOUT_MS = 5000;

/**
 * Adds a job, at most once per ID at a time. Fails if Redis does not answer in time; without the
 * limit, a request would wait for as long as Redis is down.
 */
export async function addJob<T extends object>(
  queue: Queue,
  name: string,
  id: string,
  data: T,
): Promise<void> {
  await withTimeout(
    queue.add(name, data, { jobId: id }),
    QUEUE_TIMEOUT_MS,
    'Redis did not respond',
  );
}
