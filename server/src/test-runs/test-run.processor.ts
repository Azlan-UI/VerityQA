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
import { TargetGuardService } from '../common/target-safety/target-guard.service';
import type { TestCredentials } from '../connections/credentials-cipher';
import {
  type RunTarget,
  RunTargetService,
} from '../connections/run-target.service';
import type { TestResult } from '../database/entities/test-result.entity';
import type { TestRun } from '../database/entities/test-run.entity';
import {
  TestResultStatus,
  TestRunStatus,
} from '../database/entities/test-run.enums';
import { TEST_RUN_QUEUE, type TestRunJob } from '../jobs/queues';
import { RunRecorder } from './run-recorder.service';
import { TestProblem } from './runner/test-problem';
import { TestRunner } from './runner/test-runner';

const CANCEL_CHECK_MS = 1000;

/** Runs in the worker process only, never in the API process. */
@Processor(TEST_RUN_QUEUE, { concurrency: 1, maxStalledCount: 1 })
export class TestRunProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TestRunProcessor.name);
  private readonly shutdown = new AbortController();

  constructor(
    @InjectQueue(TEST_RUN_QUEUE)
    private readonly queue: Queue<TestRunJob>,
    private readonly recorder: RunRecorder,
    private readonly targets: RunTargetService,
    private readonly runner: TestRunner,
    private readonly guard: TargetGuardService,
  ) {
    super();
  }

  /** One run at a time, even when several workers are running. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.setGlobalConcurrency(1);
  }

  /** Ends the current test, so the next worker can continue the run. */
  onModuleDestroy(): void {
    this.shutdown.abort(new TestProblem('The worker is shutting down'));
  }

  async process({ data }: Job<TestRunJob>): Promise<void> {
    const { runId } = data;
    const run = await this.recorder.start(runId);
    if (!run) return;
    this.logger.log(`Test run ${runId} started`);

    const cancelled = new AbortController();
    const cancelTimer = setInterval(() => {
      this.recorder
        .isActive(runId)
        .then((active) => {
          if (!active)
            cancelled.abort(new TestProblem('The run was cancelled'));
        })
        .catch((error: unknown) => {
          this.logger.warn(`Could not check run ${runId}: ${String(error)}`);
        });
    }, CANCEL_CHECK_MS);

    const { runTimeoutMs } = run.configJson;
    const timeUp = `The run reached its limit of ${runTimeoutMs / 60_000} minutes`;
    const expired = new AbortController();
    const used = Date.now() - (run.startedAt?.getTime() ?? Date.now());
    const limitTimer = setTimeout(
      () => expired.abort(new TestProblem(timeUp)),
      Math.max(0, runTimeoutMs - used),
    );

    try {
      const { target, account } = await this.targets.load(run);
      await this.guard.assertAllowed(target.baseUrl, target.allowedHosts);
      await this.recorder.setRunning(runId);
      const stop = AbortSignal.any([
        this.shutdown.signal,
        cancelled.signal,
        expired.signal,
      ]);
      for (const result of await this.recorder.findWaiting(runId)) {
        if (stop.aborted) break;
        await this.runTest(run, result, target, account, stop);
      }
      if (this.shutdown.signal.aborted) {
        throw new Error('The worker is shutting down');
      }
      await this.recorder.finish(runId, { skipReason: timeUp });
      this.logger.log(`Test run ${runId} ended`);
    } catch (error) {
      // The target guard explains refusals with HTTP exceptions.
      if (error instanceof TestProblem || error instanceof HttpException) {
        await this.recorder.finish(runId, {
          status: TestRunStatus.ERROR,
          errorSummary: error.message,
          skipReason: 'The run could not start',
        });
        return;
      }
      throw error;
    } finally {
      clearInterval(cancelTimer);
      clearTimeout(limitTimer);
      await this.runner.stop();
    }
  }

  /** Called after every failed attempt, including crashes found later. */
  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<TestRunJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    const { runId } = job.data;
    this.logger.error(
      `Test run ${runId}, attempt ${job.attemptsMade}: ${error.message}`,
      error.stack,
    );
    const willRetry =
      !job.finishedOn && job.attemptsMade < (job.opts.attempts ?? 1);
    if (willRetry) return;
    await this.recorder
      .finish(runId, {
        status: TestRunStatus.ERROR,
        errorSummary: 'The test runner stopped unexpectedly. Try again.',
        skipReason: 'The test runner stopped before this test',
      })
      .catch((failure: unknown) => {
        this.logger.error(`Could not record the failure: ${String(failure)}`);
      });
  }

  private async runTest(
    run: TestRun,
    result: TestResult,
    target: RunTarget,
    account: TestCredentials | null,
    stop: AbortSignal,
  ): Promise<void> {
    const maxAttempts = 1 + run.configJson.technicalRetries;
    // It was under way each time the worker died, so it may be the cause.
    if (result.attempts >= maxAttempts) {
      await this.recorder.saveOutcome(result, {
        status: TestResultStatus.INCONCLUSIVE,
        errorSummary: 'The test runner stopped during this test',
        metrics: { steps: [], checks: [] },
        evidence: [],
        technical: true,
      });
      return;
    }
    for (;;) {
      await this.recorder.beginTest(result);
      const outcome = await this.runner.run(
        result.snapshotJson,
        target,
        account,
        stop,
      );
      // The next worker repeats a test that a shutdown cut short.
      if (this.shutdown.signal.aborted) return;
      const retry =
        outcome.technical && result.attempts < maxAttempts && !stop.aborted;
      if (retry) continue;
      await this.recorder.saveOutcome(result, outcome);
      return;
    }
  }
}
