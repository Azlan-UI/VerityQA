import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { addJob } from './add-job';
import {
  DISCOVERY_QUEUE,
  PERFORMANCE_QUEUE,
  PLANNING_QUEUE,
  TEST_RUN_QUEUE,
} from './queues';

/**
 * PostgreSQL knows which runs are waiting. A Redis server that keeps nothing on
 * disk forgets them when it restarts, so they are queued again. A job that is
 * still in the queue has the same ID and is not added twice.
 */
@Injectable()
export class JobRecovery implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobRecovery.name);
  private readonly kinds: { queue: Queue; name: string; table: string }[];

  constructor(
    private readonly dataSource: DataSource,
    @InjectQueue(DISCOVERY_QUEUE) discovery: Queue,
    @InjectQueue(PLANNING_QUEUE) planning: Queue,
    @InjectQueue(TEST_RUN_QUEUE) testRuns: Queue,
    @InjectQueue(PERFORMANCE_QUEUE) performance: Queue,
  ) {
    this.kinds = [
      { queue: discovery, name: 'discover', table: 'discovery_runs' },
      { queue: planning, name: 'plan', table: 'planning_runs' },
      { queue: testRuns, name: 'run', table: 'test_runs' },
      { queue: performance, name: 'load', table: 'performance_runs' },
    ];
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.recover();
    // Also after a restart of Redis while this worker keeps running.
    const backend = this.kinds[0].queue.getBackend();
    const redis = await backend.client;
    redis.on('ready', () => void this.recover());
  }

  async recover(): Promise<void> {
    try {
      for (const { queue, name, table } of this.kinds) {
        const waiting = await this.dataSource.query<{ id: string }[]>(
          `SELECT id FROM ${table} WHERE status = 'QUEUED' ORDER BY created_at`,
        );
        for (const { id } of waiting) {
          await addJob(queue, name, id, { runId: id });
        }
        await queue.setGlobalConcurrency(1);
      }
    } catch (error) {
      this.logger.error(`Could not queue waiting runs again: ${String(error)}`);
    }
  }
}
