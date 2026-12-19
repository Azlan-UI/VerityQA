import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { findSensitiveKey } from '../common/sensitive-keys';
import { OwnershipCheck } from '../common/target-safety/ownership-check';
import { TargetGuardService } from '../common/target-safety/target-guard.service';
import {
  normalizeAllowedHosts,
  normalizeBaseUrl,
  targetHostname,
} from '../common/target-safety/target-url';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { AuditAction } from '../database/entities/audit-action.enum';
import { ConnectionStatus } from '../database/entities/connection.enums';
import { Environment } from '../database/entities/environment.entity';
import {
  EnvironmentStatus,
  EnvironmentType,
  VerificationStatus,
} from '../database/entities/environment.enums';
import { ProjectsService } from '../projects/projects.service';
import {
  ConnectionView,
  EnvironmentView,
  PaginatedConnections,
  toConnectionView,
  toEnvironmentView,
} from './connection.views';
import { CredentialsCipher } from './credentials-cipher';
import {
  CreateConnectionDto,
  ListConnectionsQueryDto,
  UpdateConnectionDto,
} from './dto/connection.dto';
import {
  CreateEnvironmentDto,
  SetCredentialsDto,
  UpdateEnvironmentDto,
} from './dto/environment.dto';

const MAX_CONFIG_BYTES = 10_000;

const hostOf = (baseUrl: string) => targetHostname(new URL(baseUrl));

@Injectable()
export class ConnectionsService {
  constructor(
    @InjectRepository(ApplicationConnection)
    private readonly connections: Repository<ApplicationConnection>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly audit: AuditService,
    private readonly targetGuard: TargetGuardService,
    private readonly cipher: CredentialsCipher,
    private readonly ownership: OwnershipCheck,
  ) {}

  async findAll(
    projectId: string,
    query: ListConnectionsQueryDto,
    user: AuthUser,
  ): Promise<PaginatedConnections> {
    await this.projects.findOne(projectId, user);
    const { page, limit } = query;
    const [items, total] = await this.withEnvironments(this.connections)
      .where('connection.projectId = :projectId', { projectId })
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items: items.map(toConnectionView), total, page, limit };
  }

  async findOne(
    projectId: string,
    connectionId: string,
    user: AuthUser,
  ): Promise<ConnectionView> {
    await this.projects.findOne(projectId, user);
    return this.load(this.connections, projectId, connectionId);
  }

  async create(
    projectId: string,
    dto: CreateConnectionDto,
    user: AuthUser,
  ): Promise<ConnectionView> {
    await this.projects.findOne(projectId, user);
    const allowedHosts = normalizeAllowedHosts(dto.allowedHosts);
    return this.write(async (manager) => {
      const repo = manager.getRepository(ApplicationConnection);
      const saved = await repo.save(
        repo.create({
          projectId,
          name: dto.name,
          kind: dto.kind,
          allowedHosts,
          status: ConnectionStatus.ACTIVE,
          authorizationConfirmedAt: new Date(),
        }),
      );
      await this.auditConnection(manager, AuditAction.CREATE, saved, user);
      return this.load(repo, projectId, saved.id);
    });
  }

  async update(
    projectId: string,
    connectionId: string,
    dto: UpdateConnectionDto,
    user: AuthUser,
  ): Promise<ConnectionView> {
    await this.projects.findOne(projectId, user);
    return this.write(async (manager) => {
      const repo = manager.getRepository(ApplicationConnection);
      const connection = await this.lock(manager, projectId, connectionId);
      if (dto.name !== undefined) connection.name = dto.name;
      if (dto.kind !== undefined) connection.kind = dto.kind;
      if (dto.status !== undefined) connection.status = dto.status;
      if (dto.allowedHosts !== undefined) {
        const allowedHosts = normalizeAllowedHosts(dto.allowedHosts);
        const environments = await manager
          .getRepository(Environment)
          .findBy({ connectionId });
        const orphan = environments.find(
          (environment) => !allowedHosts.includes(hostOf(environment.baseUrl)),
        );
        if (orphan) {
          throw new ConflictException(
            `${hostOf(orphan.baseUrl)} is still used by the environment "${orphan.name}"`,
          );
        }
        connection.allowedHosts = allowedHosts;
      }
      const saved = await repo.save(connection);
      await this.auditConnection(manager, AuditAction.UPDATE, saved, user);
      return this.load(repo, projectId, connectionId);
    });
  }

  async archive(
    projectId: string,
    connectionId: string,
    user: AuthUser,
  ): Promise<{ message: string }> {
    await this.projects.findOne(projectId, user);
    return this.write(async (manager) => {
      const connection = await this.lock(manager, projectId, connectionId);
      if (connection.status !== ConnectionStatus.ARCHIVED) {
        connection.status = ConnectionStatus.ARCHIVED;
        await manager.getRepository(ApplicationConnection).save(connection);
        await this.auditConnection(
          manager,
          AuditAction.DELETE,
          connection,
          user,
        );
      }
      return { message: 'Connection archived' };
    });
  }

  async createEnvironment(
    projectId: string,
    connectionId: string,
    dto: CreateEnvironmentDto,
    user: AuthUser,
  ): Promise<EnvironmentView> {
    const current = await this.findOne(projectId, connectionId, user);
    const baseUrl = await this.checkBaseUrl(dto.baseUrl, current.allowedHosts);
    const configJson = this.checkConfig(dto.configJson ?? {});
    return this.write(async (manager) => {
      const connection = await this.lockActive(
        manager,
        projectId,
        connectionId,
      );
      this.assertHostListed(baseUrl, connection);
      const repo = manager.getRepository(Environment);
      const saved = await repo.save(
        repo.create({
          projectId,
          connectionId,
          name: dto.name,
          type: dto.type,
          baseUrl,
          configJson,
          status:
            dto.type === EnvironmentType.PRODUCTION
              ? EnvironmentStatus.DISABLED
              : EnvironmentStatus.ENABLED,
          verificationStatus: VerificationStatus.UNVERIFIED,
          verifiedAt: null,
        }),
      );
      await this.auditEnvironment(manager, AuditAction.CREATE, saved, user);
      return toEnvironmentView(saved);
    });
  }

  async updateEnvironment(
    projectId: string,
    connectionId: string,
    environmentId: string,
    dto: UpdateEnvironmentDto,
    user: AuthUser,
  ): Promise<EnvironmentView> {
    const current = await this.findOne(projectId, connectionId, user);
    const baseUrl =
      dto.baseUrl === undefined
        ? undefined
        : await this.checkBaseUrl(dto.baseUrl, current.allowedHosts);
    const configJson =
      dto.configJson === undefined
        ? undefined
        : this.checkConfig(dto.configJson);

    return this.write(async (manager) => {
      const connection = await this.lockActive(
        manager,
        projectId,
        connectionId,
      );
      const environment = await this.loadEnvironment(
        manager,
        connectionId,
        environmentId,
      );
      const before = { ...environment };

      if (dto.name !== undefined) environment.name = dto.name;
      if (configJson !== undefined) environment.configJson = configJson;
      if (baseUrl !== undefined && baseUrl !== before.baseUrl) {
        this.assertHostListed(baseUrl, connection);
        environment.baseUrl = baseUrl;
        // Ownership was proven for the old address only.
        environment.verificationStatus = VerificationStatus.UNVERIFIED;
        environment.verifiedAt = null;
      }
      if (dto.type !== undefined && dto.type !== before.type) {
        environment.type = dto.type;
        if (dto.type === EnvironmentType.PRODUCTION) {
          environment.status = EnvironmentStatus.DISABLED;
        }
      }
      if (dto.status !== undefined) environment.status = dto.status;

      const enablesProduction =
        environment.type === EnvironmentType.PRODUCTION &&
        environment.status === EnvironmentStatus.ENABLED &&
        (environment.type !== before.type ||
          environment.status !== before.status ||
          environment.baseUrl !== before.baseUrl);
      if (enablesProduction && !dto.confirmProduction) {
        throw new BadRequestException(
          'Set confirmProduction to true to enable a production environment',
        );
      }

      const saved = await manager.getRepository(Environment).save(environment);
      await this.auditEnvironment(
        manager,
        AuditAction.UPDATE,
        saved,
        user,
        enablesProduction ? { productionEnabled: true } : {},
      );
      return toEnvironmentView(saved);
    });
  }

  async removeEnvironment(
    projectId: string,
    connectionId: string,
    environmentId: string,
    user: AuthUser,
  ): Promise<{ message: string }> {
    await this.projects.findOne(projectId, user);
    return this.write(async (manager) => {
      await this.lockActive(manager, projectId, connectionId);
      const environment = await this.loadEnvironment(
        manager,
        connectionId,
        environmentId,
      );
      await manager.getRepository(Environment).delete(environmentId);
      await this.auditEnvironment(
        manager,
        AuditAction.DELETE,
        environment,
        user,
      );
      return { message: 'Environment deleted' };
    });
  }

  /** Stores the test account, or removes it when credentials is null. */
  async setCredentials(
    projectId: string,
    connectionId: string,
    environmentId: string,
    credentials: SetCredentialsDto | null,
    user: AuthUser,
  ): Promise<EnvironmentView> {
    await this.projects.findOne(projectId, user);
    return this.write(async (manager) => {
      await this.lockActive(manager, projectId, connectionId);
      const environment = await this.loadEnvironment(
        manager,
        connectionId,
        environmentId,
      );
      environment.credentialsEncrypted = credentials
        ? this.cipher.encrypt(
            { username: credentials.username, password: credentials.password },
            environmentId,
          )
        : null;
      const saved = await manager.getRepository(Environment).save(environment);
      await this.auditEnvironment(manager, AuditAction.UPDATE, saved, user, {
        testAccount: credentials ? 'stored' : 'removed',
      });
      return toEnvironmentView(saved);
    });
  }

  /** Looks for the environment's token on the target itself. */
  async verifyOwnership(
    projectId: string,
    connectionId: string,
    environmentId: string,
    user: AuthUser,
  ): Promise<{ environment: EnvironmentView; problem: string | null }> {
    const current = await this.findOne(projectId, connectionId, user);
    const checked = current.environments.find(({ id }) => id === environmentId);
    if (!checked) throw new NotFoundException('Environment not found');
    const problem = await this.ownership.findProblem(
      checked.baseUrl,
      current.allowedHosts,
      checked.verificationToken,
    );
    return this.write(async (manager) => {
      await this.lockActive(manager, projectId, connectionId);
      const environment = await this.loadEnvironment(
        manager,
        connectionId,
        environmentId,
      );
      if (environment.baseUrl !== checked.baseUrl) {
        throw new ConflictException('The base URL changed; try again');
      }
      environment.verificationStatus = problem
        ? VerificationStatus.FAILED
        : VerificationStatus.VERIFIED;
      environment.verifiedAt = problem ? null : new Date();
      const saved = await manager.getRepository(Environment).save(environment);
      if (!problem) {
        await this.auditEnvironment(manager, AuditAction.UPDATE, saved, user, {
          ownership: 'verified',
        });
      }
      return { environment: toEnvironmentView(saved), problem };
    });
  }

  private withEnvironments(
    repo: Repository<ApplicationConnection>,
  ): SelectQueryBuilder<ApplicationConnection> {
    return repo
      .createQueryBuilder('connection')
      .leftJoinAndSelect('connection.environments', 'environment')
      .addSelect('environment.credentialsEncrypted')
      .orderBy('connection.createdAt', 'DESC')
      .addOrderBy('environment.createdAt', 'ASC');
  }

  private async load(
    repo: Repository<ApplicationConnection>,
    projectId: string,
    connectionId: string,
  ): Promise<ConnectionView> {
    const connection = await this.withEnvironments(repo)
      .where('connection.id = :connectionId', { connectionId })
      .andWhere('connection.projectId = :projectId', { projectId })
      .getOne();
    if (!connection) throw new NotFoundException('Connection not found');
    return toConnectionView(connection);
  }

  /** Locks the row so host-list and environment changes cannot interleave. */
  private async lock(
    manager: EntityManager,
    projectId: string,
    connectionId: string,
  ): Promise<ApplicationConnection> {
    const connection = await manager
      .getRepository(ApplicationConnection)
      .findOne({
        where: { id: connectionId, projectId },
        lock: { mode: 'pessimistic_write' },
      });
    if (!connection) throw new NotFoundException('Connection not found');
    return connection;
  }

  /** Locks the connection for a change, refusing archived ones. */
  async lockActive(
    manager: EntityManager,
    projectId: string,
    connectionId: string,
  ): Promise<ApplicationConnection> {
    const connection = await this.lock(manager, projectId, connectionId);
    if (connection.status === ConnectionStatus.ARCHIVED) {
      throw new ConflictException('Restore this connection before changing it');
    }
    return connection;
  }

  /** Finds the environment for a run, if a run may use it. */
  async findRunnable(
    manager: EntityManager,
    {
      connectionId,
      environmentId,
      confirmProduction,
    }: {
      connectionId: string;
      environmentId: string;
      confirmProduction?: boolean;
    },
  ): Promise<Environment> {
    const environment = await this.loadEnvironment(
      manager,
      connectionId,
      environmentId,
    );
    if (environment.status !== EnvironmentStatus.ENABLED) {
      throw new ConflictException('Enable this environment before testing it');
    }
    if (
      environment.type === EnvironmentType.PRODUCTION &&
      confirmProduction !== true
    ) {
      throw new BadRequestException(
        'Set confirmProduction to true to run tests against production',
      );
    }
    return environment;
  }

  private async loadEnvironment(
    manager: EntityManager,
    connectionId: string,
    environmentId: string,
  ): Promise<Environment> {
    const environment = await manager
      .getRepository(Environment)
      .createQueryBuilder('environment')
      .addSelect('environment.credentialsEncrypted')
      .where('environment.id = :environmentId', { environmentId })
      .andWhere('environment.connectionId = :connectionId', { connectionId })
      .getOne();
    if (!environment) throw new NotFoundException('Environment not found');
    return environment;
  }

  private async checkBaseUrl(
    value: string,
    allowedHosts: string[],
  ): Promise<string> {
    const baseUrl = normalizeBaseUrl(value);
    await this.targetGuard.assertAllowed(baseUrl, allowedHosts);
    return baseUrl;
  }

  /** Repeats the allowlist check under the lock; DNS runs before it. */
  private assertHostListed(
    baseUrl: string,
    connection: ApplicationConnection,
  ): void {
    if (!connection.allowedHosts.includes(hostOf(baseUrl))) {
      throw new ConflictException('The allowed hosts changed; try again');
    }
  }

  private checkConfig(
    config: Record<string, unknown>,
  ): Record<string, unknown> {
    const key = findSensitiveKey(config);
    if (key) {
      throw new BadRequestException(
        `configJson must not contain secrets ("${key}"); store a test account instead`,
      );
    }
    if (Buffer.byteLength(JSON.stringify(config)) > MAX_CONFIG_BYTES) {
      throw new BadRequestException('configJson is too large');
    }
    return config;
  }

  /** Runs a transaction and turns uniqueness violations into 409s. */
  private async write<T>(
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.dataSource.transaction(work);
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'UQ_environments_connection_id_base_url') {
          throw new ConflictException(
            'This connection already has an environment with that base URL',
          );
        }
        if (constraint === 'UQ_application_connections_project_id_name') {
          throw new ConflictException(
            'This project already has a connection with that name',
          );
        }
      }
      throw error;
    }
  }

  private async auditConnection(
    manager: EntityManager,
    action: AuditAction,
    connection: ApplicationConnection,
    user: AuthUser,
  ): Promise<void> {
    await this.audit.record(manager, {
      actorId: user.id,
      projectId: connection.projectId,
      action,
      entityType: 'ApplicationConnection',
      entityId: connection.id,
      safeMetadata: {
        name: connection.name,
        kind: connection.kind,
        status: connection.status,
        allowedHosts: connection.allowedHosts,
      },
    });
  }

  private async auditEnvironment(
    manager: EntityManager,
    action: AuditAction,
    environment: Environment,
    user: AuthUser,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    await this.audit.record(manager, {
      actorId: user.id,
      projectId: environment.projectId,
      action,
      entityType: 'Environment',
      entityId: environment.id,
      safeMetadata: {
        name: environment.name,
        type: environment.type,
        status: environment.status,
        baseUrl: environment.baseUrl,
        ...extra,
      },
    });
  }
}
