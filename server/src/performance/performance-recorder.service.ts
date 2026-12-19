import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ArtifactStore } from '../artifacts/artifact-store';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import {
  type PerformanceResults,
  PerformanceRun,
} from '../database/entities/performance-run.entity';
import { PerformanceRunStatus } from '../database/entities/performance-run.enums';
import { EvidenceKind } from '../database/entities/test-run.enums';
import type { LoadOutcome } from './k6-runner';

/** Stores what the worker measures. A run that has ended is never reopened. */
@Injectable()
export class PerformanceRecorder {
  constructor(
    private readonly dataSource: DataSource,
    private readonly store: ArtifactStore,
  ) {}

  /** Returns null if the run was cancelled, deleted or already started. */
  async start(runId: string): Promise<PerformanceRun | null> {
    return this.withRun(runId, [PerformanceRunStatus.QUEUED], (run, manager) =>
      manager.save(
        Object.assign(run, {
          status: PerformanceRunStatus.RUNNING,
          startedAt: new Date(),
        }),
      ),
    );
  }

  async isRunning(runId: string): Promise<boolean> {
    return this.dataSource
      .getRepository(PerformanceRun)
      .existsBy({ id: runId, status: PerformanceRunStatus.RUNNING });
  }

  async saveProgress(
    runId: string,
    resultsJson: PerformanceResults,
  ): Promise<void> {
    await this.dataSource
      .getRepository(PerformanceRun)
      .update(
        { id: runId, status: PerformanceRunStatus.RUNNING },
        { resultsJson },
      );
  }

  /** Stores nothing if the run has ended in the meantime. */
  async finish(runId: string, { results, raw }: LoadOutcome): Promise<void> {
    const file = await this.store.save(runId, 'json.gz', raw);
    let saved = false;
    try {
      const run = await this.withRun(
        runId,
        [PerformanceRunStatus.RUNNING],
        async (active, manager) => {
          await manager.insert(EvidenceArtifact, {
            ...file,
            performanceRunId: runId,
            kind: EvidenceKind.METRICS,
            contentType: 'application/gzip',
          });
          const { steps } = results;
          const passed = steps.length > 0 && steps.every((step) => step.passed);
          return manager.save(
            Object.assign(active, {
              status: passed
                ? PerformanceRunStatus.PASSED
                : PerformanceRunStatus.FAILED,
              resultsJson: results,
              completedAt: new Date(),
            }),
          );
        },
      );
      saved = run !== null;
    } finally {
      if (!saved) await this.store.remove(file.storagePath);
    }
  }

  async fail(runId: string, errorSummary: string): Promise<void> {
    await this.withRun(
      runId,
      [PerformanceRunStatus.QUEUED, PerformanceRunStatus.RUNNING],
      (run, manager) =>
        manager.save(
          Object.assign(run, {
            status: PerformanceRunStatus.ERROR,
            errorSummary: errorSummary.slice(0, 500),
            completedAt: new Date(),
          }),
        ),
    );
  }

  /** Locks the run, so that cancelling and recording cannot interleave. */
  private async withRun<T>(
    runId: string,
    statuses: PerformanceRunStatus[],
    work: (run: PerformanceRun, manager: EntityManager) => Promise<T>,
  ): Promise<T | null> {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(PerformanceRun, {
        where: { id: runId },
        lock: { mode: 'pessimistic_write' },
      });
      return run && statuses.includes(run.status) ? work(run, manager) : null;
    });
  }
}
