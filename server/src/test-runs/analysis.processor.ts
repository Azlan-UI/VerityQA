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
import {
  type FailureAnalysis,
  TestResult,
} from '../database/entities/test-result.entity';
import { ANALYSIS_QUEUE, type AnalysisJob } from '../jobs/queues';
import { OllamaError } from '../ollama/ollama.client';
import { FailureAnalyst } from './failure-analyst';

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
    private readonly analyst: FailureAnalyst,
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
    const result = await this.dataSource
      .getRepository(TestResult)
      .findOneBy({ id: data.resultId });
    if (result?.aiAnalysisJson?.status !== 'QUEUED') return;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const opinion = await this.analyst.explain(
        result,
        AbortSignal.any([this.shutdown.signal, timeout]),
      );
      await this.save(data.resultId, { status: 'COMPLETED', ...opinion });
    } catch (error) {
      if (timeout.aborted) {
        await this.fail(data.resultId, 'The AI model took too long.');
      } else if (error instanceof OllamaError) {
        await this.fail(data.resultId, error.message);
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
    const { resultId } = job.data;
    this.logger.error(`Analysis ${resultId}: ${error.message}`, error.stack);
    await this.fail(
      resultId,
      'The AI model stopped unexpectedly. Try again.',
    ).catch((failure: unknown) => {
      this.logger.error(`Could not record the failure: ${String(failure)}`);
    });
  }

  private fail(id: string, error: string): Promise<void> {
    return this.save(id, { status: 'FAILED', error });
  }

  /** Touches the analysis only, never the result it is about. */
  private async save(
    id: string,
    changes: Partial<FailureAnalysis>,
  ): Promise<void> {
    await this.dataSource
      .createQueryBuilder()
      .update(TestResult)
      .set({
        aiAnalysisJson: () => `"ai_analysis_json" || :changes::jsonb`,
      })
      .where('id = :id', { id })
      .andWhere(`"ai_analysis_json"->>'status' = 'QUEUED'`)
      .setParameter('changes', JSON.stringify(changes))
      .execute();
  }
}
