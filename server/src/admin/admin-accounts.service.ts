import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { escapeLike } from '../common/escape-like';
import { AuditAction } from '../database/entities/audit-action.enum';
import { Project } from '../database/entities/project.entity';
import { User } from '../database/entities/user.entity';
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
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly dataSource: DataSource,
    private readonly projectsService: ProjectsService,
    private readonly audit: AuditService,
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
      // Both accounts are locked in the same order, so two administrators
      // cannot disable each other at the same moment.
      const locked = await manager.find(User, {
        where: { id: In([id, admin.id]) },
        order: { id: 'ASC' },
        lock: { mode: 'for_no_key_update' },
      });
      const found = locked.find((item) => item.id === id);
      if (!found) throw new NotFoundException('User not found');
      const actor = locked.find((item) => item.id === admin.id);
      if (actor?.status !== UserStatus.ACTIVE) {
        throw new ConflictException('Your own account was just disabled');
      }
      if (found.status === status) return found;

      const previousStatus = found.status;
      found.status = status;
      const saved = await manager.save(found);
      await this.audit.record(manager, {
        actorId: admin.id,
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: id,
        safeMetadata: { name: saved.name, status, previousStatus },
      });
      if (status === UserStatus.DISABLED) {
        await this.projectsService.stopWorkOf(manager, id, admin.id);
      }
      return saved;
    });
    return (await this.withProjectCounts([user]))[0];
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
