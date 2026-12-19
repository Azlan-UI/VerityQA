import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { endpointKey } from '../common/endpoint-path';
import { ConnectionsService } from '../connections/connections.service';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { ApiEndpointSource } from '../database/entities/api-endpoint.enums';
import { AuditAction } from '../database/entities/audit-action.enum';
import { ProjectsService } from '../projects/projects.service';
import { ListApiEndpointsQueryDto } from './dto/api-imports.dto';
import { parseApiFile } from './parsers/api-file.parser';
import {
  ImportFileError,
  type ImportTarget,
  type ParsedImport,
  type SkippedOperation,
  updateEndpoint,
} from './parsers/parsed-import';

const MAX_SKIPPED_SHOWN = 50;

export type ApiEndpointView = Omit<ApiEndpoint, 'connection'>;
export type ApiEndpointSummary = Omit<
  ApiEndpointView,
  'parametersJson' | 'requestSchemaJson' | 'responseExamplesJson'
>;

export interface PaginatedApiEndpoints {
  items: ApiEndpointSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface ApiImportResult {
  connectionId: string;
  source: ApiEndpointSource;
  title: string;
  created: number;
  updated: number;
  skippedCount: number;
  skipped: SkippedOperation[];
}

/** An operation that exists, as evidence for what the application contains. */
export type EndpointEvidence = Pick<
  ApiEndpoint,
  'id' | 'method' | 'path' | 'summary'
>;

@Injectable()
export class ApiImportsService {
  constructor(
    @InjectRepository(ApiEndpoint)
    private readonly endpoints: Repository<ApiEndpoint>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly connections: ConnectionsService,
    private readonly audit: AuditService,
  ) {}

  /** Callers must have checked access to the project. */
  findEvidence(projectId: string): Promise<EndpointEvidence[]> {
    return this.endpoints.find({
      select: { id: true, method: true, path: true, summary: true },
      where: { projectId },
      order: { path: 'ASC', method: 'ASC' },
    });
  }

  /** Stores what the file describes. Never contacts the endpoints in it. */
  async importFile(
    projectId: string,
    connectionId: string,
    content: Buffer,
    user: AuthUser,
  ): Promise<ApiImportResult> {
    const connection = await this.connections.findOne(
      projectId,
      connectionId,
      user,
    );
    const parsed = this.parse(content, {
      allowedHosts: connection.allowedHosts,
      baseUrls: connection.environments.map(({ baseUrl }) => baseUrl),
    });

    return this.dataSource.transaction(async (manager) => {
      // Locking the connection makes simultaneous imports run in turn.
      await this.connections.lockActive(manager, projectId, connectionId);
      const repo = manager.getRepository(ApiEndpoint);
      const existing = new Map(
        (await repo.findBy({ connectionId })).map((endpoint) => [
          endpointKey(endpoint),
          endpoint,
        ]),
      );

      let updated = 0;
      const rows = parsed.endpoints.map((endpoint) => {
        const current = existing.get(endpointKey(endpoint));
        if (!current) {
          return repo.create({ ...endpoint, projectId, connectionId });
        }
        updated += 1;
        return Object.assign(current, updateEndpoint(current, endpoint));
      });
      await repo.save(rows, { chunk: 200 });

      const result = {
        connectionId,
        source: parsed.source,
        title: parsed.title,
        created: rows.length - updated,
        updated,
        skippedCount: parsed.skipped.length,
      };
      await this.audit.record(manager, {
        actorId: user.id,
        projectId,
        action: updated ? AuditAction.UPDATE : AuditAction.CREATE,
        entityType: 'ApiImport',
        entityId: connectionId,
        safeMetadata: result,
      });
      return { ...result, skipped: parsed.skipped.slice(0, MAX_SKIPPED_SHOWN) };
    });
  }

  async findAll(
    projectId: string,
    query: ListApiEndpointsQueryDto,
    user: AuthUser,
  ): Promise<PaginatedApiEndpoints> {
    await this.projects.findOne(projectId, user);
    const { connectionId, method, search, page, limit } = query;
    const qb = this.endpoints
      .createQueryBuilder('endpoint')
      .select([
        'endpoint.id',
        'endpoint.projectId',
        'endpoint.connectionId',
        'endpoint.method',
        'endpoint.path',
        'endpoint.summary',
        'endpoint.authType',
        'endpoint.hasScripts',
        'endpoint.source',
        'endpoint.createdAt',
        'endpoint.updatedAt',
      ])
      .where('endpoint.projectId = :projectId', { projectId });
    if (connectionId) {
      qb.andWhere('endpoint.connectionId = :connectionId', { connectionId });
    }
    if (method) qb.andWhere('endpoint.method = :method', { method });
    if (search) {
      qb.andWhere(
        '(endpoint.path ILIKE :search OR endpoint.summary ILIKE :search)',
        { search: `%${search.replace(/[\\%_]/g, '\\$&')}%` },
      );
    }
    const [items, total] = await qb
      .orderBy('endpoint.path', 'ASC')
      .addOrderBy('endpoint.method', 'ASC')
      .addOrderBy('endpoint.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(
    projectId: string,
    endpointId: string,
    user: AuthUser,
  ): Promise<ApiEndpointView> {
    await this.projects.findOne(projectId, user);
    const endpoint = await this.endpoints.findOneBy({
      id: endpointId,
      projectId,
    });
    if (!endpoint) throw new NotFoundException('API endpoint not found');
    return endpoint;
  }

  private parse(content: Buffer, target: ImportTarget): ParsedImport {
    try {
      return parseApiFile(content, target);
    } catch (error) {
      if (error instanceof ImportFileError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
