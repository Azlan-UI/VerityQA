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
import { PLANNING_QUEUE, type PlanningJob } from '../jobs/queues';
import { OllamaError } from '../ollama/ollama.client';
import { PlanningRecorder } from './planning-recorder.service';
import { PlanningError } from './planning.error';
import { TestPlanner } from './test-planner.service';

const CANCEL_CHECK_MS = 1000;

/** Runs in the worker process only, never in the API process. */
@Processor(PLANNING_QUEUE, { concurrency: 1, maxStalledCount: 1 })
export class PlanningProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PlanningProcessor.name);
  private readonly shutdown = new AbortController();

  constructor(
    @InjectQueue(PLANNING_QUEUE)
    private readonly queue: Queue<PlanningJob>,
    private readonly recorder: PlanningRecorder,
    private readonly planner: TestPlanner,
  ) {
    super();
  }

  /** One model request at a time, even when several workers are running. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.setGlobalConcurrency(1);
  }

  onModuleDestroy(): void {
    this.shutdown.abort();
  }

  async process({ data }: Job<PlanningJob>): Promise<void> {
    const { runId } = data;
    const run = await this.recorder.start(runId);
    if (!run) return;
    this.logger.log(`Planning run ${runId} started`);

    const cancelled = new AbortController();
    const timer = setInterval(() => {
      this.recorder
        .isRunning(runId)
        .then((running) => {
          if (!running) cancelled.abort();
        })
        .catch((error: unknown) => {
          this.logger.warn(`Could not check run ${runId}: ${String(error)}`);
        });
    }, CANCEL_CHECK_MS);

    try {
      const summary = await this.planner.plan(
        run,
        AbortSignal.any([this.shutdown.signal, cancelled.signal]),
      );
      if (this.shutdown.signal.aborted) {
        throw new Error('The worker is shutting down');
      }
      await this.recorder.finish(runId, summary);
      this.logger.log(`Planning run ${runId} made ${summary.created} drafts`);
    } catch (error) {
      if (!(error instanceof PlanningError || error instanceof OllamaError)) {
        throw error;
      }
      await this.recorder.fail(runId, error.message);
    } finally {
      clearInterval(timer);
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<PlanningJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    const { runId } = job.data;
    this.logger.error(`Planning run ${runId}: ${error.message}`, error.stack);
    await this.recorder
      .fail(
        runId,
        'The AI model stopped unexpectedly. Try again, or use templates.',
      )
      .catch((failure: unknown) => {
        this.logger.error(`Could not record the failure: ${String(failure)}`);
      });
  }
}
