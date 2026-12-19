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
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { ConnectionsService } from '../connections/connections.service';
import { AuditAction } from '../database/entities/audit-action.enum';
import { ConnectionKind } from '../database/entities/connection.enums';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { DiscoveryRun } from '../database/entities/discovery-run.entity';
import { DiscoveryRunStatus } from '../database/entities/discovery.enums';
import { Environment } from '../database/entities/environment.entity';
import { EnvironmentStatus } from '../database/entities/environment.enums';
import { addJob } from '../jobs/add-job';
import { DISCOVERY_QUEUE, type DiscoveryJob } from '../jobs/queues';
import { ProjectWork } from '../projects/project-work';
import { ProjectsService } from '../projects/projects.service';
import { DISCOVERY_LIMITS } from './crawl/crawl-limits';
import {
  ListDiscoveredPagesQueryDto,
  ListDiscoveryRunsQueryDto,
  StartDiscoveryDto,
} from './dto/discovery.dto';

export type DiscoveryRunView = Omit<
  DiscoveryRun,
  'connection' | 'environment' | 'createdBy'
>;
export type DiscoveredPageView = Omit<DiscoveredPage, 'discoveryRun'>;
export type DiscoveredPageSummary = Omit<DiscoveredPageView, 'elementsJson'>;

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

@Injectable()
export class DiscoveryService {
  private readonly logger = new Logger(DiscoveryService.name);

  constructor(
    @InjectRepository(DiscoveryRun)
    private readonly runs: Repository<DiscoveryRun>,
    @InjectRepository(DiscoveredPage)
    private readonly pages: Repository<DiscoveredPage>,
    @InjectQueue(DISCOVERY_QUEUE)
    private readonly queue: Queue<DiscoveryJob>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly connections: ConnectionsService,
    private readonly audit: AuditService,
    work: ProjectWork,
  ) {
    work.register(async (manager, projectIds, actorId) => {
      const runs = await manager.find(DiscoveryRun, {
        where: {
          projectId: In(projectIds),
          status: In([DiscoveryRunStatus.QUEUED, DiscoveryRunStatus.RUNNING]),
        },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const run of runs) await this.stop(manager, run, actorId);
    });
  }

  /** Queues the crawl and returns at once; the worker process does the rest. */
  async start(
    projectId: string,
    dto: StartDiscoveryDto,
    user: AuthUser,
  ): Promise<DiscoveryRunView> {
    await this.projects.findOne(projectId, user);
    const run = await this.createRun(projectId, dto, user);
    try {
      await addJob(this.queue, 'discover', run.id, { runId: run.id });
    } catch (error) {
      this.logger.error(`Could not queue run ${run.id}: ${String(error)}`);
      const message = 'The job queue is not available. Try again later.';
      await this.runs.update(
        { id: run.id, status: DiscoveryRunStatus.QUEUED },
        {
          status: DiscoveryRunStatus.FAILED,
          completedAt: new Date(),
          errorSummary: message,
        },
      );
      throw new ServiceUnavailableException(message);
    }
    return run;
  }

  /** The worker notices within about a second and stops crawling. */
  async cancel(
    projectId: string,
    runId: string,
    user: AuthUser,
  ): Promise<DiscoveryRunView> {
    await this.projects.findOne(projectId, user);
    return this.dataSource.transaction(async (manager) => {
      const run = await manager.findOne(DiscoveryRun, {
        where: { id: runId, projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new NotFoundException('Discovery run not found');
      if (
        run.status !== DiscoveryRunStatus.QUEUED &&
        run.status !== DiscoveryRunStatus.RUNNING
      ) {
        throw new ConflictException('This discovery run has already ended');
      }
      await this.stop(manager, run, user.id);
      return run;
    });
  }

  async findRuns(
    projectId: string,
    { connectionId, page, limit }: ListDiscoveryRunsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<DiscoveryRunView>> {
    await this.projects.findOne(projectId, user);
    const [items, total] = await this.runs.findAndCount({
      where: { projectId, connectionId },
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
  ): Promise<DiscoveryRunView> {
    await this.projects.findOne(projectId, user);
    const run = await this.runs.findOneBy({ id: runId, projectId });
    if (!run) throw new NotFoundException('Discovery run not found');
    return run;
  }

  async findPages(
    projectId: string,
    { runId, status, search, page, limit }: ListDiscoveredPagesQueryDto,
    user: AuthUser,
  ): Promise<Paginated<DiscoveredPageSummary>> {
    await this.projects.findOne(projectId, user);
    const columns = this.pages.metadata.columns
      .map((column) => column.propertyName)
      .filter((name) => name !== 'elementsJson');
    const qb = this.pages
      .createQueryBuilder('page')
      .select(columns.map((name) => `page.${name}`))
      .where('page.projectId = :projectId', { projectId });
    if (runId) qb.andWhere('page.discoveryRunId = :runId', { runId });
    if (status) qb.andWhere('page.status = :status', { status });
    if (search) {
      qb.andWhere('(page.path ILIKE :search OR page.title ILIKE :search)', {
        search: `%${search.replace(/[\\%_]/g, '\\$&')}%`,
      });
    }
    const [items, total] = await qb
      .orderBy('page.createdAt', runId ? 'ASC' : 'DESC')
      .addOrderBy('page.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items, total, page, limit };
  }

  async findPage(
    projectId: string,
    pageId: string,
    user: AuthUser,
  ): Promise<DiscoveredPageView> {
    await this.projects.findOne(projectId, user);
    const page = await this.pages.findOneBy({ id: pageId, projectId });
    if (!page) throw new NotFoundException('Discovered page not found');
    return page;
  }

  private async stop(
    manager: EntityManager,
    run: DiscoveryRun,
    actorId: string,
  ): Promise<void> {
    const previousStatus = run.status;
    run.status = DiscoveryRunStatus.CANCELLED;
    run.completedAt = new Date();
    await manager.save(run);
    await this.audit.record(manager, {
      actorId,
      projectId: run.projectId,
      action: AuditAction.UPDATE,
      entityType: 'DiscoveryRun',
      entityId: run.id,
      safeMetadata: { status: run.status, previousStatus },
    });
  }

  private async createRun(
    projectId: string,
    dto: StartDiscoveryDto,
    user: AuthUser,
  ): Promise<DiscoveryRun> {
    const { connectionId, environmentId } = dto;
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.projects.lockActive(manager, projectId);
        const connection = await this.connections.lockActive(
          manager,
          projectId,
          connectionId,
        );
        if (connection.kind === ConnectionKind.API) {
          throw new BadRequestException(
            'This connection is an API without a website to discover',
          );
        }
        const environment = await manager.findOneBy(Environment, {
          id: environmentId,
          connectionId,
        });
        if (!environment) throw new NotFoundException('Environment not found');
        if (environment.status !== EnvironmentStatus.ENABLED) {
          throw new ConflictException(
            'Enable this environment before discovering it',
          );
        }

        const limitsJson = {
          ...DISCOVERY_LIMITS,
          maxPages: dto.maxPages ?? DISCOVERY_LIMITS.maxPages,
          maxDepth: dto.maxDepth ?? DISCOVERY_LIMITS.maxDepth,
        };
        const { id } = await manager.save(
          manager.create(DiscoveryRun, {
            projectId,
            connectionId,
            environmentId,
            baseUrl: environment.baseUrl,
            startPaths: [...new Set(dto.startPaths)],
            limitsJson,
            createdById: user.id,
          }),
        );
        await this.audit.record(manager, {
          actorId: user.id,
          projectId,
          action: AuditAction.CREATE,
          entityType: 'DiscoveryRun',
          entityId: id,
          safeMetadata: {
            connectionId,
            environmentId,
            maxPages: limitsJson.maxPages,
            maxDepth: limitsJson.maxDepth,
          },
        });
        return manager.findOneByOrFail(DiscoveryRun, { id });
      });
    } catch (error) {
      const { constraint } =
        error instanceof QueryFailedError
          ? (error.driverError as { constraint?: string })
          : {};
      if (constraint === 'UQ_discovery_runs_active_environment') {
        throw new ConflictException(
          'Discovery is already queued or running for this environment',
        );
      }
      throw error;
    }
  }
}
