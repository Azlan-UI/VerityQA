import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { moduleForPath } from '../common/application-modules';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { DiscoveredPageStatus } from '../database/entities/discovery.enums';
import { ApplicationModule } from '../database/entities/requirement.enums';

/** A page that exists, as evidence for what the application contains. */
export type PageEvidence = Pick<
  DiscoveredPage,
  'id' | 'path' | 'title' | 'status' | 'moduleCandidate'
>;
/** An operation that exists, as evidence for what the application contains. */
export type EndpointEvidence = Pick<
  ApiEndpoint,
  'id' | 'method' | 'path' | 'summary'
>;

export interface Inventory {
  pages: PageEvidence[];
  endpoints: EndpointEvidence[];
}

export interface DetailedEvidence {
  pages: DiscoveredPage[];
  endpoints: ApiEndpoint[];
}

/**
 * Reads what discovery and imports found. Used by the API and the worker.
 * Callers must have checked access to the project.
 */
@Injectable()
export class EvidenceService {
  constructor(private readonly dataSource: DataSource) {}

  async inventory(projectId: string): Promise<Inventory> {
    const [pages, endpoints] = await Promise.all([
      this.findPages(projectId),
      this.dataSource.getRepository(ApiEndpoint).find({
        select: { id: true, method: true, path: true, summary: true },
        where: { projectId },
        order: { path: 'ASC', method: 'ASC' },
      }),
    ]);
    return { pages, endpoints };
  }

  /** Everything known about the first few pages and endpoints of a module. */
  async details(
    { pages, endpoints }: Inventory,
    module: ApplicationModule,
    limit: number,
  ): Promise<DetailedEvidence> {
    const pageIds = pages
      .filter(({ moduleCandidate }) => moduleCandidate === module)
      .slice(0, limit)
      .map(({ id }) => id);
    const endpointIds = endpoints
      .filter(({ path, summary }) => moduleForPath(path, summary) === module)
      .slice(0, limit)
      .map(({ id }) => id);
    const [fullPages, fullEndpoints] = await Promise.all([
      this.dataSource
        .getRepository(DiscoveredPage)
        .find({ where: { id: In(pageIds) }, order: { path: 'ASC' } }),
      this.dataSource.getRepository(ApiEndpoint).find({
        where: { id: In(endpointIds) },
        order: { path: 'ASC', method: 'ASC' },
      }),
    ]);
    return { pages: fullPages, endpoints: fullEndpoints };
  }

  /**
   * The newest sighting of each path, if the page could be opened or needs a
   * sign-in.
   */
  private async findPages(projectId: string): Promise<PageEvidence[]> {
    const pages = await this.dataSource
      .getRepository(DiscoveredPage)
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
}
