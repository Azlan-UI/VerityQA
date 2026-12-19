import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { ApiEndpointSource } from '../database/entities/api-endpoint.enums';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { ConnectionStatus } from '../database/entities/connection.enums';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { DiscoveryRun } from '../database/entities/discovery-run.entity';
import { DiscoveryRunStatus } from '../database/entities/discovery.enums';
import { Environment } from '../database/entities/environment.entity';
import { EnvironmentStatus } from '../database/entities/environment.enums';
import type { ObservedEndpoint } from './crawl/observed-endpoints';
import type {
  CrawledPage,
  CrawlResult,
  CrawlTarget,
} from './crawl/site-crawler';
import { DiscoveryError } from './discovery.error';
import { describeObserved, findKnown } from './observed-endpoint.merge';

const ACTIVE = In([DiscoveryRunStatus.QUEUED, DiscoveryRunStatus.RUNNING]);

/** Stores what the worker finds. A cancelled run is never reopened. */
@Injectable()
export class DiscoveryRecorder {
  constructor(private readonly dataSource: DataSource) {}

  /** Returns false if the run was cancelled, finished or deleted. */
  async start(runId: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const { affected } = await manager.update(
        DiscoveryRun,
        { id: runId, status: ACTIVE },
        { status: DiscoveryRunStatus.RUNNING, startedAt: new Date() },
      );
      if (!affected) return false;
      // A retry starts over, so drop what the failed attempt stored.
      await manager.delete(DiscoveredPage, { discoveryRunId: runId });
      return true;
    });
  }

  /** Settings may have changed while the run was waiting, so check again. */
  async loadTarget(runId: string): Promise<CrawlTarget> {
    const run = await this.dataSource
      .getRepository(DiscoveryRun)
      .findOneByOrFail({ id: runId });
    const connection = await this.dataSource
      .getRepository(ApplicationConnection)
      .findOneByOrFail({ id: run.connectionId });
    if (connection.status !== ConnectionStatus.ACTIVE) {
      throw new DiscoveryError('The connection was archived');
    }
    const environment = run.environmentId
      ? await this.dataSource
          .getRepository(Environment)
          .findOneBy({ id: run.environmentId })
      : null;
    if (
      environment?.status !== EnvironmentStatus.ENABLED ||
      environment.baseUrl !== run.baseUrl
    ) {
      throw new DiscoveryError(
        'The environment was changed, disabled or deleted after this run was started',
      );
    }
    return {
      baseUrl: run.baseUrl,
      startPaths: run.startPaths,
      allowedHosts: connection.allowedHosts,
      limits: run.limitsJson,
    };
  }

  async isRunning(runId: string): Promise<boolean> {
    return this.dataSource.getRepository(DiscoveryRun).existsBy({
      id: runId,
      status: DiscoveryRunStatus.RUNNING,
    });
  }

  async savePage(runId: string, page: CrawledPage): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const run = await this.lockRun(manager, runId);
      if (run?.status !== DiscoveryRunStatus.RUNNING) return;
      await manager
        .createQueryBuilder()
        .insert()
        .into(DiscoveredPage)
        .values({
          ...page,
          discoveryRunId: runId,
          projectId: run.projectId,
          connectionId: run.connectionId,
        })
        .orIgnore()
        .execute();
    });
  }

  /** Also keeps what a cancelled run found before it stopped. */
  async finish(runId: string, result: CrawlResult): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const { connectionId } = await manager.findOneByOrFail(DiscoveryRun, {
        id: runId,
      });
      // The same lock as imports, so both see each other's endpoints.
      await manager.findOne(ApplicationConnection, {
        where: { id: connectionId },
        lock: { mode: 'pessimistic_write' },
      });
      const run = await this.lockRun(manager, runId);
      if (!run) return;
      const endpointsAdded = await this.saveEndpoints(
        manager,
        run,
        result.endpoints,
      );
      if (run.status === DiscoveryRunStatus.RUNNING) {
        run.status = DiscoveryRunStatus.COMPLETED;
        run.completedAt = new Date();
      }
      run.summaryJson = {
        pages: result.pages.length,
        endpointsAdded,
        endpointsSeen: result.endpoints.length,
        stoppedBy: result.stoppedBy,
        blockedHosts: result.blockedHosts,
        skippedLinks: result.skippedLinks,
      };
      await manager.save(run);
    });
  }

  /** The message is shown to the developer, so it must be safe to read. */
  async fail(runId: string, message: string): Promise<void> {
    await this.dataSource.getRepository(DiscoveryRun).update(
      { id: runId, status: ACTIVE },
      {
        status: DiscoveryRunStatus.FAILED,
        completedAt: new Date(),
        errorSummary: message.slice(0, 500),
      },
    );
  }

  private lockRun(manager: EntityManager, id: string) {
    return manager.findOne(DiscoveryRun, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** Never changes an endpoint that a file describes. */
  private async saveEndpoints(
    manager: EntityManager,
    run: DiscoveryRun,
    observed: ObservedEndpoint[],
  ): Promise<number> {
    const { connectionId, projectId } = run;
    const repo = manager.getRepository(ApiEndpoint);
    const known = await repo.findBy({ connectionId });
    let added = 0;
    for (const endpoint of observed) {
      const current = findKnown(known, endpoint);
      if (!current) {
        added += 1;
        known.push(
          await repo.save(
            repo.create({
              ...describeObserved(endpoint),
              projectId,
              connectionId,
              discoveryRunId: run.id,
            }),
          ),
        );
      } else if (current.source === ApiEndpointSource.OBSERVED) {
        await repo.save(
          Object.assign(current, describeObserved(endpoint, current)),
        );
      }
    }
    return added;
  }
}
