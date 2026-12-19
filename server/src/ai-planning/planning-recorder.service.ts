import { Injectable } from '@nestjs/common';
import { DataSource, In, Not } from 'typeorm';
import { PlanningRun } from '../database/entities/planning-run.entity';
import type { PlanningSummary } from '../database/entities/planning-run.entity';
import { Requirement } from '../database/entities/requirement.entity';
import {
  ApplicationModule,
  RequirementStatus,
} from '../database/entities/requirement.enums';
import { TestCase } from '../database/entities/test-case.entity';
import {
  PlanningRunStatus,
  TestCaseAuthor,
  TestCaseStatus,
} from '../database/entities/test-case.enums';
import { saveDrafts, type TestCaseDraft } from '../test-cases/draft-writer';
import { PlanningError } from './planning.error';

const ACTIVE = In([PlanningRunStatus.QUEUED, PlanningRunStatus.RUNNING]);

/** Stores what the worker does. A cancelled run is never reopened. */
@Injectable()
export class PlanningRecorder {
  constructor(private readonly dataSource: DataSource) {}

  /** Returns null if the run was cancelled, finished or deleted. */
  async start(runId: string): Promise<PlanningRun | null> {
    return this.dataSource.transaction(async (manager) => {
      const { affected } = await manager.update(
        PlanningRun,
        { id: runId, status: ACTIVE },
        { status: PlanningRunStatus.RUNNING, startedAt: new Date() },
      );
      if (!affected) return null;
      // After a crash the run starts over, so drop what nobody has reviewed.
      await manager.delete(TestCase, {
        planningRunId: runId,
        status: TestCaseStatus.DRAFT,
      });
      return manager.findOneByOrFail(PlanningRun, { id: runId });
    });
  }

  /** The scope may have changed while the run was waiting. */
  async loadRequirement(run: PlanningRun): Promise<Requirement> {
    const requirement = await this.dataSource
      .getRepository(Requirement)
      .findOneByOrFail({ id: run.requirementId });
    if (requirement.status !== RequirementStatus.APPROVED) {
      throw new PlanningError(
        'The requirement was changed after this run was started. Approve it and try again.',
      );
    }
    return requirement;
  }

  async findTitles(
    projectId: string,
    module: ApplicationModule,
  ): Promise<string[]> {
    const cases = await this.dataSource.getRepository(TestCase).find({
      select: { id: true, title: true },
      where: { projectId, module, status: Not(TestCaseStatus.ARCHIVED) },
      order: { createdAt: 'DESC' },
      take: 20,
    });
    return cases.map(({ title }) => title);
  }

  async isRunning(runId: string): Promise<boolean> {
    return this.dataSource
      .getRepository(PlanningRun)
      .existsBy({ id: runId, status: PlanningRunStatus.RUNNING });
  }

  /** Saves nothing once the run was cancelled. */
  async save(
    runId: string,
    drafts: TestCaseDraft[],
  ): Promise<{ created: number; duplicates: TestCaseDraft[] }> {
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(PlanningRun, {
        where: { id: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (run?.status !== PlanningRunStatus.RUNNING) {
        return { created: 0, duplicates: [] };
      }
      const { saved, duplicates } = await saveDrafts(
        manager,
        {
          projectId: run.projectId,
          requirementId: run.requirementId,
          planningRunId: run.id,
          createdById: run.createdById,
          generatedBy: TestCaseAuthor.AI,
        },
        drafts,
      );
      return { created: saved.length, duplicates };
    });
  }

  /** A cancelled run keeps its status, but still says what it made. */
  async finish(runId: string, summaryJson: PlanningSummary): Promise<void> {
    const runs = this.dataSource.getRepository(PlanningRun);
    await runs.update({ id: runId }, { summaryJson });
    await runs.update(
      { id: runId, status: PlanningRunStatus.RUNNING },
      { status: PlanningRunStatus.COMPLETED, completedAt: new Date() },
    );
  }

  /** The message is shown to the developer, so it must be safe to read. */
  async fail(runId: string, message: string): Promise<void> {
    await this.dataSource.getRepository(PlanningRun).update(
      { id: runId, status: ACTIVE },
      {
        status: PlanningRunStatus.FAILED,
        completedAt: new Date(),
        errorSummary: message.slice(0, 500),
      },
    );
  }
}
