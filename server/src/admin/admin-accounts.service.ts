import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  Repository,
} from 'typeorm';
import { ArtifactStore } from '../artifacts/artifact-store';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { escapeLike } from '../common/escape-like';
import { AuditAction } from '../database/entities/audit-action.enum';
import { Project } from '../database/entities/project.entity';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import { User } from '../database/entities/user.entity';
import { UserRole } from '../database/entities/user-role.enum';
import { UserStatus } from '../database/entities/user-status.enum';
import type { Paginated } from '../discovery/discovery.service';
import { ListProjectsQueryDto } from '../projects/dto/list-projects-query.dto';
import { ProjectsService } from '../projects/projects.service';
import { ListUsersQueryDto } from './dto/admin.dto';

/** Never includes the password hash. */
export type AccountView = Pick<
  User,
  'id' | 'name' | 'email' | 'role' | 'status' | 'createdAt'
> & { projectCount: number };

export type AdminProjectView = Omit<Project, 'owner'> & {
  owner: Pick<User, 'id' | 'name' | 'email' | 'status'>;
};

@Injectable()
export class AdminAccountsService {
  private readonly logger = new Logger(AdminAccountsService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly dataSource: DataSource,
    private readonly projectsService: ProjectsService,
    private readonly audit: AuditService,
    private readonly store: ArtifactStore,
  ) {}

  async findUsers({
    search,
    role,
    status,
    page,
    limit,
  }: ListUsersQueryDto): Promise<Paginated<AccountView>> {
    const query = this.users.createQueryBuilder('user');
    if (role) query.andWhere('user.role = :role', { role });
    if (status) query.andWhere('user.status = :status', { status });
    if (search) {
      query.andWhere('(user.name ILIKE :q OR user.email ILIKE :q)', {
        q: `%${escapeLike(search)}%`,
      });
    }
    const [users, total] = await query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const items = await this.withProjectCounts(users);
    return { items, total, page, limit };
  }

  /**
   * A disabled user cannot sign in, an open session ends with its next request,
   * and everything that runs for the user's projects is stopped.
   */
  async setUserStatus(
    id: string,
    status: UserStatus,
    admin: AuthUser,
  ): Promise<AccountView> {
    if (id === admin.id) {
      throw new ConflictException('You cannot change your own account status');
    }
    const user = await this.dataSource.transaction(async (manager) => {
      const [found] = await this.lockUsers(manager, { id }, admin);
      if (!found) throw new NotFoundException('User not found');
      if (found.status !== status) {
        await this.saveStatus(manager, found, status, admin);
      }
      return found;
    });
    return (await this.withProjectCounts([user]))[0];
  }

  /** Disables every active account, or all with one role, except the administrator's own. */
  async disableUsers(
    role: UserRole | 'ALL',
    admin: AuthUser,
  ): Promise<{ disabled: number }> {
    return this.dataSource.transaction(async (manager) => {
      const active = await this.lockUsers(
        manager,
        { status: UserStatus.ACTIVE, ...(role !== 'ALL' && { role }) },
        admin,
      );
      for (const user of active) {
        await this.saveStatus(manager, user, UserStatus.DISABLED, admin);
      }
      return { disabled: active.length };
    });
  }

  /**
   * Deletes an account with its projects, results and evidence, for good. It
   * must be disabled first, so nothing of it runs any more. What it did stays
   * in the audit log, without a name.
   */
  async deleteUser(id: string, admin: AuthUser): Promise<{ message: string }> {
    if (id === admin.id) {
      throw new ConflictException('You cannot delete your own account');
    }
    const files = await this.dataSource.transaction(async (manager) => {
      const [user] = await this.lockUsers(manager, { id }, admin);
      if (!user) throw new NotFoundException('User not found');
      if (user.status !== UserStatus.DISABLED) {
        throw new ConflictException(
          'Disable this account before you delete it',
        );
      }
      const evidence = await manager
        .createQueryBuilder(EvidenceArtifact, 'artifact')
        .select('artifact.storagePath', 'path')
        .leftJoin('artifact.testResult', 'result')
        .leftJoin('result.testRun', 'testRun')
        .leftJoin('artifact.performanceRun', 'performanceRun')
        .innerJoin(
          Project,
          'project',
          'project.id IN (testRun.projectId, performanceRun.projectId)',
        )
        .where('project.ownerId = :id', { id })
        .getRawMany<{ path: string }>();
      const projects = await manager.countBy(Project, { ownerId: id });
      // The database deletes everything that belongs to the account.
      await manager.delete(User, id);
      await this.audit.record(manager, {
        actorId: admin.id,
        action: AuditAction.DELETE,
        entityType: 'User',
        entityId: id,
        safeMetadata: { name: user.name, role: user.role, projects },
      });
      return evidence;
    });
    // Only now is it certain that no record refers to the files.
    for (const { path } of files) {
      await this.store.remove(path).catch((error: unknown) => {
        this.logger.error(`Could not delete evidence: ${String(error)}`);
      });
    }
    return { message: 'Account deleted' };
  }

  /**
   * Locks these accounts and the administrator's own in the same order, so two
   * administrators cannot disable each other at the same moment. Returns them
   * without the administrator.
   */
  private async lockUsers(
    manager: EntityManager,
    where: FindOptionsWhere<User>,
    admin: AuthUser,
  ): Promise<User[]> {
    const locked = await manager.find(User, {
      where: [where, { id: admin.id }],
      order: { id: 'ASC' },
      lock: { mode: 'for_no_key_update' },
    });
    const actor = locked.find(({ id }) => id === admin.id);
    if (actor?.status !== UserStatus.ACTIVE) {
      throw new ConflictException('Your own account was just disabled');
    }
    return locked.filter((user) => user !== actor);
  }

  /** The caller has locked the account and knows that the status is new. */
  private async saveStatus(
    manager: EntityManager,
    user: User,
    status: UserStatus,
    admin: AuthUser,
  ): Promise<void> {
    const previousStatus = user.status;
    user.status = status;
    await manager.save(user);
    await this.audit.record(manager, {
      actorId: admin.id,
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: user.id,
      safeMetadata: { name: user.name, status, previousStatus },
    });
    if (status === UserStatus.DISABLED) {
      await this.projectsService.stopWorkOf(manager, user.id, admin.id);
    }
  }

  async findProjects({
    search,
    status,
    page,
    limit,
  }: ListProjectsQueryDto): Promise<Paginated<AdminProjectView>> {
    const query = this.projects
      .createQueryBuilder('project')
      .innerJoin('project.owner', 'owner')
      .addSelect(['owner.id', 'owner.name', 'owner.email', 'owner.status']);
    if (status) query.andWhere('project.status = :status', { status });
    if (search) {
      query.andWhere(
        '(project.name ILIKE :q OR owner.name ILIKE :q OR owner.email ILIKE :q)',
        { q: `%${escapeLike(search)}%` },
      );
    }
    const [items, total] = await query
      .orderBy('project.createdAt', 'DESC')
      .addOrderBy('project.id')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items, total, page, limit };
  }

  private async withProjectCounts(users: User[]): Promise<AccountView[]> {
    const counts = await this.projects
      .createQueryBuilder('project')
      .select('project.ownerId', 'ownerId')
      .addSelect('COUNT(*)::int', 'count')
      .where('project.ownerId = ANY(:ids)', { ids: users.map(({ id }) => id) })
      .groupBy('project.ownerId')
      .getRawMany<{ ownerId: string; count: number }>();
    return users.map(({ id, name, email, role, status, createdAt }) => ({
      id,
      name,
      email,
      role,
      status,
      createdAt,
      projectCount: counts.find(({ ownerId }) => ownerId === id)?.count ?? 0,
    }));
  }
}
