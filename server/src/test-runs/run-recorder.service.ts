import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { ArtifactStore, type StoredFile } from '../artifacts/artifact-store';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import { TestResult } from '../database/entities/test-result.entity';
import { TestRun } from '../database/entities/test-run.entity';
import {
  EvidenceKind,
  TestRunStatus,
} from '../database/entities/test-run.enums';
import { ACTIVE, ACTIVE_STATUSES, closeRun, type Closing } from './run-closing';
import type { TestOutcome } from './runner/test-runner';

const FILES: Record<EvidenceKind, { extension: string; contentType: string }> =
  {
    [EvidenceKind.SCREENSHOT]: { extension: 'png', contentType: 'image/png' },
    [EvidenceKind.TRACE]: {
      extension: 'zip',
      contentType: 'application/zip',
    },
    [EvidenceKind.LOG]: {
      extension: 'txt',
      contentType: 'text/plain; charset=utf-8',
    },
    [EvidenceKind.METRICS]: {
      extension: 'json.gz',
      contentType: 'application/gzip',
    },
  };

/** Stores what the worker finds. A run that has ended is never reopened. */
@Injectable()
export class RunRecorder {
  constructor(
    private readonly dataSource: DataSource,
    private readonly store: ArtifactStore,
  ) {}

  /** Returns null if the run was cancelled, finished or deleted. */
  async start(runId: string): Promise<TestRun | null> {
    return this.withActiveRun(runId, async (run, manager) => {
      run.status = TestRunStatus.PREPARING;
      // A second attempt keeps the time that the first one used.
      run.startedAt ??= new Date();
      return manager.save(run);
    });
  }

  async setRunning(runId: string): Promise<void> {
    await this.dataSource
      .getRepository(TestRun)
      .update({ id: runId, status: ACTIVE }, { status: TestRunStatus.RUNNING });
  }

  async isActive(runId: string): Promise<boolean> {
    return this.dataSource
      .getRepository(TestRun)
      .existsBy({ id: runId, status: ACTIVE });
  }

  async findWaiting(runId: string): Promise<TestResult[]> {
    return this.dataSource.getRepository(TestResult).find({
      where: { testRunId: runId, status: IsNull() },
      order: { position: 'ASC' },
    });
  }

  /** Counted before the test starts, so that a crash counts too. */
  async beginTest(result: TestResult): Promise<void> {
    result.attempts += 1;
    result.startedAt = new Date();
    await this.dataSource
      .getRepository(TestResult)
      .update(
        { id: result.id, status: IsNull() },
        { attempts: result.attempts, startedAt: result.startedAt },
      );
  }

  /** Stores nothing if the run has ended in the meantime. */
  async saveOutcome(result: TestResult, outcome: TestOutcome): Promise<void> {
    const files: (StoredFile & { kind: EvidenceKind })[] = [];
    let saved = false;
    try {
      for (const { kind, content } of outcome.evidence) {
        const { extension } = FILES[kind];
        files.push({
          kind,
          ...(await this.store.save(result.testRunId, extension, content)),
        });
      }
      saved =
        (await this.withActiveRun(result.testRunId, async (_run, manager) => {
          await manager.update(TestResult, result.id, {
            status: outcome.status,
            errorSummary: outcome.errorSummary,
            metricsJson: outcome.metrics,
            durationMs: Date.now() - (result.startedAt?.getTime() ?? 0),
          });
          await manager.insert(
            EvidenceArtifact,
            files.map((file) => ({
              ...file,
              testResultId: result.id,
              contentType: FILES[file.kind].contentType,
            })),
          );
          return true;
        })) ?? false;
    } finally {
      if (!saved) {
        for (const file of files) await this.store.remove(file.storagePath);
      }
    }
  }

  async finish(runId: string, closing: Closing): Promise<void> {
    await this.withActiveRun(runId, (run, manager) =>
      closeRun(manager, run, closing),
    );
  }

  /** Locks the run, so that cancelling and recording cannot interleave. */
  private async withActiveRun<T>(
    runId: string,
    work: (run: TestRun, manager: EntityManager) => Promise<T>,
  ): Promise<T | null> {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(TestRun, {
        where: { id: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run || !ACTIVE_STATUSES.includes(run.status)) return null;
      return work(run, manager);
    });
  }
}
