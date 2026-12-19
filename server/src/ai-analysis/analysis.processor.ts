import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import {
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { PerformanceRun } from '../database/entities/performance-run.entity';
import {
  type FailureAnalysis,
  TestResult,
} from '../database/entities/test-result.entity';
import { ANALYSIS_QUEUE, type AnalysisJob } from '../jobs/queues';
import { OllamaError } from '../ollama/ollama.client';
import { describeLoad } from '../performance/describe-load';
import { describeResult } from '../test-runs/describe-result';
import { Analyst } from './analyst';

const TIMEOUT_MS = 5 * 60_000;

/** Runs in the worker process only, never in the API process. */
@Processor(ANALYSIS_QUEUE, { concurrency: 1, maxStalledCount: 1 })
export class AnalysisProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AnalysisProcessor.name);
  private readonly shutdown = new AbortController();

  constructor(
    @InjectQueue(ANALYSIS_QUEUE)
    private readonly queue: Queue<AnalysisJob>,
    private readonly dataSource: DataSource,
    private readonly analyst: Analyst,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.setGlobalConcurrency(1);
  }

  onModuleDestroy(): void {
    this.shutdown.abort();
  }

  async process({ data }: Job<AnalysisJob>): Promise<void> {
    const record = await this.describe(data);
    if (record === null) return;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const opinion = await this.analyst.explain(
        record,
        AbortSignal.any([this.shutdown.signal, timeout]),
      );
      await this.save(data, { status: 'COMPLETED', ...opinion });
    } catch (error) {
      if (timeout.aborted) {
        await this.fail(data, 'The AI model took too long.');
      } else if (error instanceof OllamaError) {
        await this.fail(data, error.message);
      } else {
        throw error;
      }
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<AnalysisJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    this.logger.error(`Analysis ${job.data.id}: ${error.message}`, error.stack);
    await this.fail(
      job.data,
      'The AI model stopped unexpectedly. Try again.',
    ).catch((failure: unknown) => {
      this.logger.error(`Could not record the failure: ${String(failure)}`);
    });
  }

  /** Returns null if nothing is waiting for an answer. */
  private async describe({ subject, id }: AnalysisJob): Promise<string | null> {
    if (subject === 'PerformanceRun') {
      const run = await this.dataSource.manager.findOneBy(PerformanceRun, {
        id,
      });
      return run?.aiAnalysisJson?.status === 'QUEUED'
        ? describeLoad(run)
        : null;
    }
    const result = await this.dataSource.manager.findOneBy(TestResult, { id });
    return result?.aiAnalysisJson?.status === 'QUEUED'
      ? describeResult(result)
      : null;
  }

  private fail(job: AnalysisJob, error: string): Promise<void> {
    return this.save(job, { status: 'FAILED', error });
  }

  /** Touches the analysis only, never the result it is about. */
  private async save(
    { subject, id }: AnalysisJob,
    changes: Partial<FailureAnalysis>,
  ): Promise<void> {
    await this.dataSource
      .createQueryBuilder()
      .update(subject === 'PerformanceRun' ? PerformanceRun : TestResult)
      .set({
        aiAnalysisJson: () => `"ai_analysis_json" || :changes::jsonb`,
      })
      .where('id = :id', { id })
      .andWhere(`"ai_analysis_json"->>'status' = 'QUEUED'`)
      .setParameter('changes', JSON.stringify(changes))
      .execute();
  }
}
