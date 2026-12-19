import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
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
import { AnalysisRequests } from '../ai-analysis/analysis-requests.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { TargetGuardService } from '../common/target-safety/target-guard.service';
import { ConnectionsService } from '../connections/connections.service';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { AuditAction } from '../database/entities/audit-action.enum';
import {
  EnvironmentType,
  VerificationStatus,
} from '../database/entities/environment.enums';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import {
  type LoadRequest,
  type PerformanceResults,
  PerformanceRun,
} from '../database/entities/performance-run.entity';
import {
  PerformanceRunStatus,
  PerformanceType,
} from '../database/entities/performance-run.enums';
import type { Paginated } from '../discovery/discovery.service';
import { addJob } from '../jobs/add-job';
import { PERFORMANCE_QUEUE, type PerformanceJob } from '../jobs/queues';
import { ProjectWork } from '../projects/project-work';
import { ProjectsService } from '../projects/projects.service';
import {
  ListPerformanceRunsQueryDto,
  StartPerformanceRunDto,
} from './dto/performance-run.dto';
import { findLoadProblem } from './load-plan';
import { checkRequest } from './request-rules';

export type PerformanceRunView = Omit<
  PerformanceRun,
  | 'connection'
  | 'environment'
  | 'createdBy'
  | 'evidence'
  | 'resultsJson'
  | 'aiAnalysisJson'
> & { bestStep: PerformanceResults['bestStep'] };

export type PerformanceResultsView = Pick<
  PerformanceRun,
  'status' | 'resultsJson' | 'aiAnalysisJson'
> & { evidence: Pick<EvidenceArtifact, 'id' | 'kind' | 'sizeBytes'>[] };

const QUEUE_PROBLEM = 'The job queue is not available. Try again later.';

@Injectable()
export class PerformanceService {
  private readonly logger = new Logger(PerformanceService.name);

  constructor(
    @InjectRepository(PerformanceRun)
    private readonly runs: Repository<PerformanceRun>,
    @InjectQueue(PERFORMANCE_QUEUE)
    private readonly queue: Queue<PerformanceJob>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly connections: ConnectionsService,
    private readonly guard: TargetGuardService,
    private readonly audit: AuditService,
    private readonly analysis: AnalysisRequests,
    work: ProjectWork,
  ) {
    work.register(async (manager, projectIds, actorId) => {
      const runs = await manager.find(PerformanceRun, {
        where: {
          projectId: In(projectIds),
          status: In([
            PerformanceRunStatus.QUEUED,
            PerformanceRunStatus.RUNNING,
          ]),
        },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const run of runs) await this.stop(manager, run, actorId);
    });
  }

  /** Queues the run and returns at once; the worker process does the rest. */
  async start(
    projectId: string,
    dto: StartPerformanceRunDto,
    user: AuthUser,
  ): Promise<PerformanceRunView> {
    const { allowedHosts, environments } = await this.connections.findOne(
      projectId,
      dto.connectionId,
      user,
    );
    const problem = findLoadProblem(dto);
    if (problem) throw new BadRequestException(problem);
    if (
      dto.requestsPerUser &&
      dto.type !== PerformanceType.LOAD &&
      dto.type !== PerformanceType.SOAK
    ) {
      throw new BadRequestException(
        'Only load and soak tests can limit the requests of each user',
      );
    }
    const target = environments.find(({ id }) => id === dto.environmentId);
    if (!target) throw new NotFoundException('Environment not found');
    // DNS is asked before the transaction, and again by the worker.
    await this.guard.assertAllowed(target.baseUrl, allowedHosts);

    const run = await this.createRun(projectId, dto, user);
    try {
      await addJob(this.queue, 'load', run.id, { runId: run.id });
    } catch (error) {
      this.logger.error(`Could not queue run ${run.id}: ${String(error)}`);
      await this.runs.update(
        { id: run.id, status: PerformanceRunStatus.QUEUED },
        {
          status: PerformanceRunStatus.ERROR,
          completedAt: new Date(),
          errorSummary: QUEUE_PROBLEM,
        },
      );
      throw new ServiceUnavailableException(QUEUE_PROBLEM);
    }
    return toView(run);
  }

  async findAll(
    projectId: string,
    { status, page, limit }: ListPerformanceRunsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<PerformanceRunView>> {
    await this.projects.findOne(projectId, user);
    const [items, total] = await this.runs.findAndCount({
      where: { projectId, status },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items: items.map(toView), total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<PerformanceRunView> {
    return toView(await this.load(id, user));
  }

  /** While the run is active, these are the results so far. */
  async findResults(
    id: string,
    user: AuthUser,
  ): Promise<PerformanceResultsView> {
    return this.toResults(await this.load(id, user));
  }

  /** The worker notices within about a second and stops k6. */
  async cancel(id: string, user: AuthUser): Promise<PerformanceRunView> {
    await this.load(id, user);
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOneOrFail(PerformanceRun, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        run.status !== PerformanceRunStatus.QUEUED &&
        run.status !== PerformanceRunStatus.RUNNING
      ) {
        throw new ConflictException('This performance run has already ended');
      }
      await this.stop(manager, run, user.id);
      return toView(run);
    });
  }

  /** Asks the local AI model for an opinion. It never changes the result. */
  async requestAnalysis(
    id: string,
    user: AuthUser,
  ): Promise<PerformanceResultsView> {
    const { projectId } = await this.load(id, user);
    const run = await this.analysis.request(
      'PerformanceRun',
      id,
      { projectId, actorId: user.id },
      ({ status }) => {
        if (
          status !== PerformanceRunStatus.PASSED &&
          status !== PerformanceRunStatus.FAILED
        ) {
          throw new ConflictException(
            'Only a run that passed or failed can be explained',
          );
        }
      },
    );
    return this.toResults(run);
  }

  private async load(id: string, user: AuthUser): Promise<PerformanceRun> {
    const run = await this.runs.findOneBy({ id });
    return this.projects.assertOwned(
      run,
      run?.projectId,
      user,
      'Performance run not found',
    );
  }

  private async toResults({
    id,
    status,
    resultsJson,
    aiAnalysisJson,
  }: PerformanceRun): Promise<PerformanceResultsView> {
    const evidence = await this.dataSource
      .getRepository(EvidenceArtifact)
      .find({
        select: { id: true, kind: true, sizeBytes: true },
        where: { performanceRunId: id },
      });
    return { status, resultsJson, aiAnalysisJson, evidence };
  }

  private async stop(
    manager: EntityManager,
    run: PerformanceRun,
    actorId: string,
  ): Promise<void> {
    const previousStatus = run.status;
    run.status = PerformanceRunStatus.CANCELLED;
    run.completedAt = new Date();
    await manager.save(run);
    await this.audit.record(manager, {
      actorId,
      projectId: run.projectId,
      action: AuditAction.UPDATE,
      entityType: 'PerformanceRun',
      entityId: run.id,
      safeMetadata: { status: run.status, previousStatus },
    });
  }

  private async createRun(
    projectId: string,
    dto: StartPerformanceRunDto,
    user: AuthUser,
  ): Promise<PerformanceRun> {
    const { connectionId, environmentId } = dto;
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.projects.lockActive(manager, projectId);
        await this.connections.lockActive(manager, projectId, connectionId);
        const environment = await this.connections.findRunnable(manager, dto);
        if (environment.verificationStatus !== VerificationStatus.VERIFIED) {
          throw new ConflictException(
            'Verify that you own this environment before putting load on it',
          );
        }
        if (dto.signIn && !environment.credentialsEncrypted) {
          throw new ConflictException(
            'This environment has no test account. Add one to the connection.',
          );
        }
        const { requests, signIn } = await this.readRequests(manager, dto);
        const isProduction = environment.type === EnvironmentType.PRODUCTION;
        const { id } = await manager.save(
          manager.create(PerformanceRun, {
            projectId,
            connectionId,
            environmentId,
            baseUrl: environment.baseUrl,
            type: dto.type,
            configJson: {
              environmentName: environment.name,
              environmentType: environment.type,
              virtualUsers: dto.virtualUsers,
              requestsPerSecond: dto.requestsPerSecond,
              rampUpSeconds: dto.rampUpSeconds,
              durationSeconds: dto.durationSeconds,
              thinkTimeMs: dto.thinkTimeMs,
              requestsPerUser: dto.requestsPerUser ?? null,
              thresholds: { ...dto.thresholds },
              requests,
              signIn,
            },
            createdById: user.id,
          }),
        );
        await this.audit.record(manager, {
          actorId: user.id,
          projectId,
          action: AuditAction.CREATE,
          entityType: 'PerformanceRun',
          entityId: id,
          safeMetadata: {
            connectionId,
            environmentId,
            environmentType: environment.type,
            type: dto.type,
            virtualUsers: dto.virtualUsers,
            durationSeconds: dto.durationSeconds,
            ...(isProduction && { productionConfirmed: true }),
          },
        });
        return manager.findOneByOrFail(PerformanceRun, { id });
      });
    } catch (error) {
      const { constraint } =
        error instanceof QueryFailedError
          ? (error.driverError as { constraint?: string })
          : {};
      if (constraint === 'UQ_performance_runs_active_environment') {
        throw new ConflictException(
          'A performance run is already waiting or running for this environment',
        );
      }
      throw error;
    }
  }

  /** Only endpoints that are known for this connection can be called. */
  private async readRequests(
    manager: EntityManager,
    { connectionId, requests, signIn }: StartPerformanceRunDto,
  ): Promise<{ requests: LoadRequest[]; signIn: LoadRequest | null }> {
    const chosen = [...requests, ...(signIn ? [signIn] : [])];
    const endpoints = await manager.findBy(ApiEndpoint, {
      connectionId,
      id: In(chosen.map(({ endpointId }) => endpointId)),
    });
    const checked = chosen.map((item) => {
      const endpoint = endpoints.find(({ id }) => id === item.endpointId);
      if (!endpoint) {
        throw new BadRequestException('A chosen endpoint does not exist');
      }
      const result = checkRequest(item, endpoint, item === signIn);
      if ('problem' in result) throw new BadRequestException(result.problem);
      return result.request;
    });
    return {
      requests: checked.slice(0, requests.length),
      signIn: checked.at(requests.length) ?? null,
    };
  }
}

/** Results can be large, so they have a route of their own. */
function toView(run: PerformanceRun): PerformanceRunView {
  return {
    id: run.id,
    projectId: run.projectId,
    connectionId: run.connectionId,
    environmentId: run.environmentId,
    baseUrl: run.baseUrl,
    type: run.type,
    status: run.status,
    configJson: run.configJson,
    bestStep: run.resultsJson?.bestStep ?? null,
    errorSummary: run.errorSummary,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    createdById: run.createdById,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}
