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
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { ConnectionsService } from '../connections/connections.service';
import { AuditAction } from '../database/entities/audit-action.enum';
import { ConnectionKind } from '../database/entities/connection.enums';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { DiscoveryRun } from '../database/entities/discovery-run.entity';
import {
  DiscoveredPageStatus,
  DiscoveryRunStatus,
} from '../database/entities/discovery.enums';
import { Environment } from '../database/entities/environment.entity';
import { EnvironmentStatus } from '../database/entities/environment.enums';
import { DISCOVERY_QUEUE, type DiscoveryJob } from '../jobs/queues';
import { ProjectsService } from '../projects/projects.service';
import { DISCOVERY_LIMITS } from './crawl/crawl-limits';
import {
  ListDiscoveredPagesQueryDto,
  ListDiscoveryRunsQueryDto,
  StartDiscoveryDto,
} from './dto/discovery.dto';

const QUEUE_TIMEOUT_MS = 5000;

export type DiscoveryRunView = Omit<
  DiscoveryRun,
  'connection' | 'environment' | 'createdBy'
>;
export type DiscoveredPageView = Omit<DiscoveredPage, 'discoveryRun'>;
export type DiscoveredPageSummary = Omit<DiscoveredPageView, 'elementsJson'>;

/** A page that exists, as evidence for what the application contains. */
export type PageEvidence = Pick<
  DiscoveredPage,
  'id' | 'path' | 'title' | 'status' | 'moduleCandidate'
>;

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
  ) {}

  /** Queues the crawl and returns at once; the worker process does the rest. */
  async start(
    projectId: string,
    dto: StartDiscoveryDto,
    user: AuthUser,
  ): Promise<DiscoveryRunView> {
    await this.projects.findOne(projectId, user);
    const run = await this.createRun(projectId, dto, user);
    try {
      await this.enqueue(run.id);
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
      const previousStatus = run.status;
      run.status = DiscoveryRunStatus.CANCELLED;
      run.completedAt = new Date();
      await manager.save(run);
      await this.audit.record(manager, {
        actorId: user.id,
        projectId,
        action: AuditAction.UPDATE,
        entityType: 'DiscoveryRun',
        entityId: run.id,
        safeMetadata: { status: run.status, previousStatus },
      });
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

  /**
   * The newest sighting of each path, if the page could be opened or needs a
   * sign-in. Callers must have checked access to the project.
   */
  async findEvidence(projectId: string): Promise<PageEvidence[]> {
    const pages = await this.pages
      .createQueryBuilder('page')
      .select([
        'page.id',
        'page.path',
        'page.title',
        'page.status',
        'page.moduleCandidate',
      ])
      .distinctOn(['page.connectionId', 'page.path'])
      .where('page.projectId = :projectId', { projectId })
      .orderBy('page.connectionId')
      .addOrderBy('page.path')
      .addOrderBy('page.createdAt', 'DESC')
      .getMany();
    return pages.filter(
      ({ status }) =>
        status === DiscoveredPageStatus.ACCESSIBLE ||
        status === DiscoveredPageStatus.PROTECTED,
    );
  }

  private async createRun(
    projectId: string,
    dto: StartDiscoveryDto,
    user: AuthUser,
  ): Promise<DiscoveryRun> {
    const { connectionId, environmentId } = dto;
    try {
      return await this.dataSource.transaction(async (manager) => {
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

  /** Without a limit, this would wait for as long as Redis is down. */
  private async enqueue(runId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Redis did not respond')),
        QUEUE_TIMEOUT_MS,
      );
    });
    const added = this.queue.add('discover', { runId }, { jobId: runId });
    // If the timeout wins, a later failure must not crash the process.
    added.catch(() => undefined);
    try {
      await Promise.race([added, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
