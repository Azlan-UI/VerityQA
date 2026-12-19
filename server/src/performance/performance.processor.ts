import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import {
  HttpException,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { OwnershipCheck } from '../common/target-safety/ownership-check';
import { TargetGuardService } from '../common/target-safety/target-guard.service';
import { RunTargetService } from '../connections/run-target.service';
import { VerificationStatus } from '../database/entities/environment.enums';
import type { PerformanceRun } from '../database/entities/performance-run.entity';
import { PERFORMANCE_QUEUE, type PerformanceJob } from '../jobs/queues';
import { K6Runner } from './k6-runner';
import { LoadProblem } from './load-problem';
import { PerformanceRecorder } from './performance-recorder.service';

const CANCEL_CHECK_MS = 1000;

/** Runs in the worker process only, never in the API process. */
@Processor(PERFORMANCE_QUEUE, { concurrency: 1, maxStalledCount: 0 })
export class PerformanceProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PerformanceProcessor.name);
  private readonly shutdown = new AbortController();

  constructor(
    @InjectQueue(PERFORMANCE_QUEUE)
    private readonly queue: Queue<PerformanceJob>,
    private readonly recorder: PerformanceRecorder,
    private readonly targets: RunTargetService,
    private readonly guard: TargetGuardService,
    private readonly ownership: OwnershipCheck,
    private readonly k6: K6Runner,
  ) {
    super();
  }

  /** One run at a time, even when several workers are running. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.setGlobalConcurrency(1);
  }

  onModuleDestroy(): void {
    this.shutdown.abort();
  }

  async process({ data }: Job<PerformanceJob>): Promise<void> {
    const { runId } = data;
    const run = await this.recorder.start(runId);
    if (!run) return;
    this.logger.log(`Performance run ${runId} started`);

    const cancelled = new AbortController();
    const cancelTimer = setInterval(() => {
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
      await this.carryOut(
        run,
        AbortSignal.any([this.shutdown.signal, cancelled.signal]),
      );
      this.logger.log(`Performance run ${runId} ended`);
    } catch (error) {
      // Nothing to store: cancelling has closed the run already.
      if (cancelled.signal.aborted) return;
      if (this.shutdown.signal.aborted) {
        await this.recorder.fail(
          runId,
          'The worker was stopped during the run. Try again.',
        );
        return;
      }
      // The checks of the target explain refusals with HTTP exceptions.
      if (error instanceof LoadProblem || error instanceof HttpException) {
        await this.recorder.fail(runId, error.message);
        return;
      }
      throw error;
    } finally {
      clearInterval(cancelTimer);
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<PerformanceJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    const { runId } = job.data;
    this.logger.error(
      `Performance run ${runId}: ${error.message}`,
      error.stack,
    );
    await this.recorder
      .fail(runId, 'The load test stopped unexpectedly. Try again.')
      .catch((failure: unknown) => {
        this.logger.error(`Could not record the failure: ${String(failure)}`);
      });
  }

  /** Checks everything again, because the run may have waited for long. */
  private async carryOut(
    run: PerformanceRun,
    signal: AbortSignal,
  ): Promise<void> {
    const { target, environment, account } = await this.targets.load(run);
    const { baseUrl, allowedHosts } = target;
    await this.guard.assertAllowed(baseUrl, allowedHosts);
    if (environment.verificationStatus !== VerificationStatus.VERIFIED) {
      throw new LoadProblem('This environment is no longer verified');
    }
    const problem = await this.ownership.findProblem(
      baseUrl,
      allowedHosts,
      environment.verificationToken,
    );
    if (problem) {
      throw new LoadProblem(`The ownership check failed: ${problem}`);
    }
    const { signIn } = run.configJson;
    if (signIn && !account) {
      throw new LoadProblem('This environment no longer has a test account');
    }
    const outcome = await this.k6.run(run, {
      account: signIn && account,
      signal,
      onProgress: (results) => {
        this.recorder.saveProgress(run.id, results).catch((error: unknown) => {
          this.logger.warn(`Could not save progress: ${String(error)}`);
        });
      },
    });
    await this.recorder.finish(run.id, outcome);
  }
}
