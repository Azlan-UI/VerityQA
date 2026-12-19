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
import { DiscoveredPageStatus } from '../database/entities/discovery.enums';
import { DISCOVERY_QUEUE, type DiscoveryJob } from '../jobs/queues';
import { SiteCrawler } from './crawl/site-crawler';
import { DiscoveryRecorder } from './discovery-recorder.service';
import { DiscoveryError } from './discovery.error';

const CANCEL_CHECK_MS = 1000;

/** Runs in the worker process only, never in the API process. */
@Processor(DISCOVERY_QUEUE, { concurrency: 1, maxStalledCount: 1 })
export class DiscoveryProcessor
  extends WorkerHost
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DiscoveryProcessor.name);
  private readonly shutdown = new AbortController();

  constructor(
    @InjectQueue(DISCOVERY_QUEUE)
    private readonly queue: Queue<DiscoveryJob>,
    private readonly recorder: DiscoveryRecorder,
    private readonly crawler: SiteCrawler,
    private readonly guard: TargetGuardService,
  ) {
    super();
  }

  /** One crawl at a time, even when several workers are running. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.setGlobalConcurrency(1);
  }

  /** Ends the current crawl, so its job can be retried by the next worker. */
  onModuleDestroy(): void {
    this.shutdown.abort();
  }

  async process({ data }: Job<DiscoveryJob>): Promise<void> {
    const { runId } = data;
    if (!(await this.recorder.start(runId))) return;
    this.logger.log(`Discovery run ${runId} started`);

    const cancelled = new AbortController();
    const timer = setInterval(() => {
      this.recorder
        .isRunning(runId)
        .then((running) => running || cancelled.abort())
        .catch((error: unknown) => {
          this.logger.warn(`Could not check run ${runId}: ${String(error)}`);
        });
    }, CANCEL_CHECK_MS);

    try {
      const target = await this.recorder.loadTarget(runId);
      await this.guard.assertAllowed(target.baseUrl, target.allowedHosts);
      const result = await this.crawler.crawl(
        target,
        (page) => this.recorder.savePage(runId, page),
        AbortSignal.any([this.shutdown.signal, cancelled.signal]),
      );
      if (this.shutdown.signal.aborted) {
        throw new Error('The worker is shutting down');
      }
      const [first] = result.pages;
      if (
        result.pages.length === 1 &&
        first.status === DiscoveredPageStatus.INACCESSIBLE &&
        !cancelled.signal.aborted
      ) {
        throw new DiscoveryError(`Could not open the site. ${first.detail}.`);
      }
      await this.recorder.finish(runId, result);
      this.logger.log(
        `Discovery run ${runId} ended with ${result.pages.length} pages`,
      );
    } catch (error) {
      // The target guard explains refusals with HTTP exceptions.
      if (error instanceof DiscoveryError || error instanceof HttpException) {
        await this.recorder.fail(runId, error.message);
        return;
      }
      throw error;
    } finally {
      clearInterval(timer);
    }
  }

  /** Called after every failed attempt, including crashes found later. */
  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<DiscoveryJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    this.logger.error(
      `Discovery run ${job.data.runId}, attempt ${job.attemptsMade}: ${error.message}`,
      error.stack,
    );
    const willRetry =
      !job.finishedOn && job.attemptsMade < (job.opts.attempts ?? 1);
    if (willRetry) return;
    await this.recorder
      .fail(job.data.runId, 'The crawler stopped unexpectedly. Try again.')
      .catch((failure: unknown) => {
        this.logger.error(`Could not record the failure: ${String(failure)}`);
      });
  }
}
