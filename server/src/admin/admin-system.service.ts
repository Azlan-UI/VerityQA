import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { DatabaseHealthService } from '../common/health/database-health.service';
import {
  LatencyService,
  type EndpointLatency,
} from '../common/metrics/latency.service';
import { withTimeout } from '../common/with-timeout';
import {
  ANALYSIS_QUEUE,
  DISCOVERY_QUEUE,
  PERFORMANCE_QUEUE,
  PLANNING_QUEUE,
  TEST_RUN_QUEUE,
} from '../jobs/queues';
import { OllamaClient, type AiStatus } from '../ollama/ollama.client';

const REDIS_TIMEOUT_MS = 3000;

export interface QueueStatus {
  name: string;
  waiting: number;
  active: number;
  /** Whether a worker process takes jobs from this queue. */
  hasWorker: boolean;
}

export interface SystemStatus {
  checkedAt: Date;
  database: { ready: boolean };
  redis: { ready: boolean };
  /** Ready when every queue has a worker. Unknown without Redis. */
  worker: { ready: boolean | null };
  ai: AiStatus;
  /** Empty without Redis. */
  queues: QueueStatus[];
  /** This hour and the one before. Null without Redis. */
  latency: EndpointLatency[] | null;
}

export interface RunCounts {
  kind: 'DISCOVERY' | 'PLANNING' | 'TEST' | 'PERFORMANCE';
  total: number;
  lastWeek: number;
  /** Waiting or running. */
  active: number;
  /** Could not be carried out. A failed test is not one of these. */
  problemsLastDay: number;
}

export interface AdminSummary {
  users: { active: number; disabled: number };
  projects: { active: number; archived: number };
  runs: RunCounts[];
}

@Injectable()
export class AdminSystemService {
  private readonly queues: Queue[];

  constructor(
    private readonly dataSource: DataSource,
    private readonly database: DatabaseHealthService,
    private readonly ollama: OllamaClient,
    private readonly latency: LatencyService,
    @InjectQueue(DISCOVERY_QUEUE) discovery: Queue,
    @InjectQueue(PLANNING_QUEUE) planning: Queue,
    @InjectQueue(TEST_RUN_QUEUE) testRuns: Queue,
    @InjectQueue(PERFORMANCE_QUEUE) performance: Queue,
    @InjectQueue(ANALYSIS_QUEUE) analysis: Queue,
  ) {
    this.queues = [discovery, planning, testRuns, performance, analysis];
  }

  async check(): Promise<SystemStatus> {
    const [{ ready }, ai, queues, latency] = await Promise.all([
      this.database.getReadiness(),
      this.ollama.status(),
      this.checkQueues(),
      this.latency.summarize(),
    ]);
    return {
      checkedAt: new Date(),
      database: { ready },
      redis: { ready: queues !== null },
      worker: { ready: queues && queues.every(({ hasWorker }) => hasWorker) },
      ai,
      queues: queues ?? [],
      latency,
    };
  }

  async summarize(): Promise<AdminSummary> {
    const [counts, runs] = await Promise.all([
      this.dataSource.query<Record<string, number>[]>(
        `SELECT
           (SELECT COUNT(*) FROM users WHERE status = 'ACTIVE')::int AS "activeUsers",
           (SELECT COUNT(*) FROM users WHERE status = 'DISABLED')::int AS "disabledUsers",
           (SELECT COUNT(*) FROM projects WHERE status = 'ACTIVE')::int AS "activeProjects",
           (SELECT COUNT(*) FROM projects WHERE status = 'ARCHIVED')::int AS "archivedProjects"`,
      ),
      this.countRuns(),
    ]);
    const [all] = counts;
    return {
      users: { active: all.activeUsers, disabled: all.disabledUsers },
      projects: { active: all.activeProjects, archived: all.archivedProjects },
      runs,
    };
  }

  private countRuns(): Promise<RunCounts[]> {
    const from = (kind: RunCounts['kind'], table: string, problem: string) =>
      `SELECT '${kind}' AS kind, COUNT(*)::int AS total,
              (COUNT(*) FILTER (WHERE created_at > now() - interval '7 days'))::int AS "lastWeek",
              (COUNT(*) FILTER (WHERE completed_at IS NULL))::int AS active,
              (COUNT(*) FILTER (WHERE status::text = '${problem}' AND created_at > now() - interval '1 day'))::int AS "problemsLastDay"
         FROM ${table}`;
    return this.dataSource.query(
      [
        from('DISCOVERY', 'discovery_runs', 'FAILED'),
        from('PLANNING', 'planning_runs', 'FAILED'),
        from('TEST', 'test_runs', 'ERROR'),
        from('PERFORMANCE', 'performance_runs', 'ERROR'),
      ].join(' UNION ALL '),
    );
  }

  /** Null if Redis does not answer. */
  private async checkQueues(): Promise<QueueStatus[] | null> {
    const check = async (queue: Queue): Promise<QueueStatus> => {
      const [counts, workers] = await Promise.all([
        queue.getJobCounts('waiting', 'delayed', 'active'),
        queue.getWorkersCount(),
      ]);
      return {
        name: queue.name,
        waiting: counts.waiting + counts.delayed,
        active: counts.active,
        hasWorker: workers > 0,
      };
    };
    try {
      return await withTimeout(
        Promise.all(this.queues.map(check)),
        REDIS_TIMEOUT_MS,
        'Redis did not respond',
      );
    } catch {
      return null;
    }
  }
}
