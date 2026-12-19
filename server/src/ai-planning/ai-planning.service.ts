import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { AuditAction } from '../database/entities/audit-action.enum';
import { PlanningRun } from '../database/entities/planning-run.entity';
import { Requirement } from '../database/entities/requirement.entity';
import { RequirementStatus } from '../database/entities/requirement.enums';
import type { TestCase } from '../database/entities/test-case.entity';
import {
  PlanningRunStatus,
  TestCaseAuthor,
} from '../database/entities/test-case.enums';
import type { Paginated } from '../discovery/discovery.service';
import { EvidenceService, type Inventory } from '../evidence/evidence.service';
import { addJob } from '../jobs/add-job';
import { PLANNING_QUEUE, type PlanningJob } from '../jobs/queues';
import { ProjectWork } from '../projects/project-work';
import { ProjectsService } from '../projects/projects.service';
import { saveDrafts } from '../test-cases/draft-writer';
import { TEST_CASE_TYPES } from '../test-cases/plan-rules';
import { ListPlanningRunsQueryDto } from './dto/planning.dto';
import { type AiStatus, OllamaClient } from '../ollama/ollama.client';
import { PLANNING_LIMITS } from './planning-limits';
import { buildTemplates } from './templates';

const MAX_TEMPLATES = 30;

export type PlanningRunView = Omit<
  PlanningRun,
  'project' | 'requirement' | 'createdBy'
>;

export interface TemplateResult {
  created: Pick<TestCase, 'id' | 'title'>[];
  /** How many tests the project already had. */
  duplicates: number;
}

/** The API half of planning: it queues runs and makes template tests. */
@Injectable()
export class AiPlanningService {
  private readonly logger = new Logger(AiPlanningService.name);

  constructor(
    @InjectRepository(PlanningRun)
    private readonly runs: Repository<PlanningRun>,
    @InjectQueue(PLANNING_QUEUE)
    private readonly queue: Queue<PlanningJob>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly evidence: EvidenceService,
    private readonly ollama: OllamaClient,
    private readonly audit: AuditService,
    work: ProjectWork,
  ) {
    work.register(async (manager, projectIds, actorId) => {
      const runs = await manager.find(PlanningRun, {
        where: {
          projectId: In(projectIds),
          status: In([PlanningRunStatus.QUEUED, PlanningRunStatus.RUNNING]),
        },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const run of runs) await this.stop(manager, run, actorId);
    });
  }

  status(): Promise<AiStatus> {
    return this.ollama.status();
  }

  async start(
    projectId: string,
    requirementId: string,
    user: AuthUser,
  ): Promise<PlanningRunView> {
    await this.projects.findOne(projectId, user);
    const requirement = await this.dataSource
      .getRepository(Requirement)
      .findOneBy({ id: requirementId, projectId });
    assertPlannable(requirement);
    await this.findInventory(requirement);
    const { problem } = await this.ollama.status();
    if (problem) throw new ServiceUnavailableException(problem);

    const run = await this.createRun(projectId, requirementId, user);
    try {
      await addJob(this.queue, 'plan', run.id, { runId: run.id });
    } catch (error) {
      this.logger.error(`Could not queue run ${run.id}: ${String(error)}`);
      const message = 'The job queue is not available. Try again later.';
      await this.runs.update(
        { id: run.id, status: PlanningRunStatus.QUEUED },
        {
          status: PlanningRunStatus.FAILED,
          completedAt: new Date(),
          errorSummary: message,
        },
      );
      throw new ServiceUnavailableException(message);
    }
    return run;
  }

  /** Drafts that were already saved are kept. */
  async cancel(
    projectId: string,
    runId: string,
    user: AuthUser,
  ): Promise<PlanningRunView> {
    await this.projects.findOne(projectId, user);
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(PlanningRun, {
        where: { id: runId, projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new NotFoundException('Planning run not found');
      if (
        run.status !== PlanningRunStatus.QUEUED &&
        run.status !== PlanningRunStatus.RUNNING
      ) {
        throw new ConflictException('This planning run has already ended');
      }
      await this.stop(manager, run, user.id);
      return run;
    });
  }

  async findRuns(
    projectId: string,
    { requirementId, page, limit }: ListPlanningRunsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<PlanningRunView>> {
    await this.projects.findOne(projectId, user);
    const [items, total] = await this.runs.findAndCount({
      where: { projectId, requirementId },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async findRun(
    projectId: string,
    runId: string,
    user: AuthUser,
  ): Promise<PlanningRunView> {
    await this.projects.findOne(projectId, user);
    const run = await this.runs.findOneBy({ id: runId, projectId });
    if (!run) throw new NotFoundException('Planning run not found');
    return run;
  }

  /** Works without the AI model, Redis and the worker. */
  async createFromTemplates(
    projectId: string,
    requirementId: string,
    user: AuthUser,
  ): Promise<TemplateResult> {
    await this.projects.findOne(projectId, user);
    return this.dataSource.transaction(async (manager) => {
      // The lock keeps a double click from making everything twice.
      const requirement = await manager.findOne(Requirement, {
        where: { id: requirementId, projectId },
        lock: { mode: 'pessimistic_write' },
      });
      assertPlannable(requirement);
      const inventory = await this.findInventory(requirement);
      const perModule = await Promise.all(
        requirement.modules.map(async (module) => {
          const details = await this.evidence.details(
            inventory,
            module,
            PLANNING_LIMITS.maxItemsPerModule,
          );
          return buildTemplates(module, requirement.testTypes, details);
        }),
      );
      const { saved, duplicates } = await saveDrafts(
        manager,
        {
          projectId,
          requirementId,
          createdById: user.id,
          generatedBy: TestCaseAuthor.TEMPLATE,
        },
        takeTurns(perModule).slice(0, MAX_TEMPLATES),
      );
      if (saved.length > 0) {
        await this.audit.record(manager, {
          actorId: user.id,
          projectId,
          action: AuditAction.UPDATE,
          entityType: 'Requirement',
          entityId: requirementId,
          safeMetadata: { templateTestCases: saved.length },
        });
      }
      return {
        created: saved.map(({ id, title }) => ({ id, title })),
        duplicates: duplicates.length,
      };
    });
  }

  private async findInventory({
    projectId,
    modules,
  }: Requirement): Promise<Inventory> {
    const inventory = await this.evidence.inventory(projectId);
    for (const module of modules) {
      const found = await this.evidence.details(inventory, module, 1);
      if (found.pages.length + found.endpoints.length > 0) return inventory;
    }
    throw new ConflictException(
      'Nothing was discovered for these modules. Run discovery or import an API first, or write the test cases yourself.',
    );
  }

  private async stop(
    manager: EntityManager,
    run: PlanningRun,
    actorId: string,
  ): Promise<void> {
    run.status = PlanningRunStatus.CANCELLED;
    run.completedAt = new Date();
    await manager.save(run);
    await this.record(manager, AuditAction.UPDATE, run, actorId);
  }

  private async createRun(
    projectId: string,
    requirementId: string,
    user: AuthUser,
  ): Promise<PlanningRun> {
    const { promptVersion, contextTokens, maxCases } = PLANNING_LIMITS;
    const { model } = this.ollama;
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.projects.lockActive(manager, projectId);
        const { id } = await manager.save(
          manager.create(PlanningRun, {
            projectId,
            requirementId,
            configJson: { model, promptVersion, contextTokens, maxCases },
            createdById: user.id,
          }),
        );
        const run = await manager.findOneByOrFail(PlanningRun, { id });
        await this.record(manager, AuditAction.CREATE, run, user.id);
        return run;
      });
    } catch (error) {
      const { constraint } =
        error instanceof QueryFailedError
          ? (error.driverError as { constraint?: string })
          : {};
      if (constraint === 'UQ_planning_runs_active_requirement') {
        throw new ConflictException(
          'Test cases are already being drafted for this requirement',
        );
      }
      throw error;
    }
  }

  private async record(
    manager: EntityManager,
    action: AuditAction,
    { id, projectId, requirementId, status, configJson }: PlanningRun,
    actorId: string,
  ): Promise<void> {
    await this.audit.record(manager, {
      actorId,
      projectId,
      action,
      entityType: 'PlanningRun',
      entityId: id,
      safeMetadata: { requirementId, status, model: configJson.model },
    });
  }
}

function assertPlannable(
  requirement: Requirement | null,
): asserts requirement is Requirement {
  if (!requirement) throw new NotFoundException('Requirement not found');
  if (requirement.status !== RequirementStatus.APPROVED) {
    throw new ConflictException("Approve the requirement's scope first");
  }
  if (!TEST_CASE_TYPES.some((type) => requirement.testTypes.includes(type))) {
    throw new ConflictException(
      'This requirement only asks for performance tests, which are set up separately',
    );
  }
}

/** The first of each list, then the second of each, and so on. */
function takeTurns<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return Array.from({ length: longest }, (_, i) =>
    lists.flatMap((list) => list.slice(i, i + 1)),
  ).flat();
}
