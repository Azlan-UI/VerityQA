import type { Queue } from 'bullmq';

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
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Redis did not respond')),
      QUEUE_TIMEOUT_MS,
    );
  });
  const added = queue.add(name, data, { jobId: id });
  // If the timeout wins, a later failure must not crash the process.
  added.catch(() => undefined);
  try {
    await Promise.race([added, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
