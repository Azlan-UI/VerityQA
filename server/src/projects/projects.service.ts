import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Project } from '../database/entities/project.entity';
import { ProjectStatus } from '../database/entities/project-status.enum';
import { AuthUser } from '../auth/auth.types';
import { User } from '../database/entities/user.entity';
import { UserRole } from '../database/entities/user-role.enum';
import { UserStatus } from '../database/entities/user-status.enum';
import { escapeLike } from '../common/escape-like';
import { ProjectWork } from './project-work';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';
import { EvidenceFiles } from '../artifacts/evidence-files';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../database/entities/audit-action.enum';

export interface PaginatedProjects {
  items: Project[];
  total: number;
  page: number;
  limit: number;
}

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly work: ProjectWork,
    private readonly evidence: EvidenceFiles,
  ) {}

  /** Only the owner. Administrators manage projects without opening them. */
  private assertCanAccess(project: Project, user: AuthUser): void {
    if (project.ownerId !== user.id) {
      // 404 to avoid leaking existence across users
      throw new NotFoundException('Project not found');
    }
  }

  async create(dto: CreateProjectDto, user: AuthUser): Promise<Project> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Project);
      const project = repo.create({
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        status: dto.status ?? ProjectStatus.ACTIVE,
        ownerId: user.id,
      });
      const saved = await repo.save(project);
      await this.audit.record(manager, {
        actorId: user.id,
        projectId: saved.id,
        action: AuditAction.CREATE,
        entityType: 'Project',
        entityId: saved.id,
        safeMetadata: { name: saved.name, status: saved.status },
      });
      return saved;
    });
  }

  async findAll(
    query: ListProjectsQueryDto,
    user: AuthUser,
  ): Promise<PaginatedProjects> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = this.projects
      .createQueryBuilder('project')
      .where('project.ownerId = :ownerId', { ownerId: user.id });

    if (query.status) {
      qb.andWhere('project.status = :status', { status: query.status });
    }
    if (query.search) {
      qb.andWhere('(project.name ILIKE :q OR project.description ILIKE :q)', {
        q: `%${escapeLike(query.search)}%`,
      });
    }

    qb.orderBy('project.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<Project> {
    const project = await this.projects.findOne({ where: { id } });
    if (!project) throw new NotFoundException('Project not found');
    this.assertCanAccess(project, user);
    return project;
  }

  /** Gives the same answer for a missing record and for someone else's. */
  async assertOwned<T>(
    record: T | null | undefined,
    projectId: string | undefined,
    user: AuthUser,
    message: string,
  ): Promise<T> {
    if (!record || !projectId) throw new NotFoundException(message);
    try {
      await this.findOne(projectId, user);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException(message);
      }
      throw error;
    }
    return record;
  }

  /**
   * Must come first in a transaction that starts a run. The lock makes sure
   * that a project cannot be archived without stopping the new run.
   */
  async lockActive(manager: EntityManager, id: string): Promise<void> {
    const project = await manager.findOne(Project, {
      where: { id },
      lock: { mode: 'pessimistic_read' },
    });
    if (!project) throw new NotFoundException('Project not found');
    if (project.status === ProjectStatus.ARCHIVED) {
      throw new ConflictException(
        'This project is archived. Restore it before you start something new.',
      );
    }
    const owner = await manager.findOneByOrFail(User, { id: project.ownerId });
    if (owner.status !== UserStatus.ACTIVE) {
      throw new ConflictException(
        "The account of this project's owner is disabled",
      );
    }
  }

  /** Ends all active runs of a user's projects, for example when the account is disabled. */
  async stopWorkOf(
    manager: EntityManager,
    ownerId: string,
    actorId: string,
  ): Promise<void> {
    const projects = await manager.find(Project, {
      where: { ownerId },
      order: { id: 'ASC' },
      lock: { mode: 'for_no_key_update' },
    });
    await this.work.stopAll(
      manager,
      projects.map(({ id }) => id),
      actorId,
    );
  }

  async update(
    id: string,
    dto: UpdateProjectDto,
    user: AuthUser,
  ): Promise<Project> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Project);
      const project = await this.lock(manager, id, user);

      if (dto.name !== undefined) project.name = dto.name.trim();
      if (dto.description !== undefined)
        project.description = dto.description?.trim() || null;
      // Sending the same status again must not turn it into an administrator's lock.
      if (dto.status !== undefined && dto.status !== project.status) {
        await this.changeStatus(manager, project, dto.status, user);
      }

      const saved = await repo.save(project);
      await this.audit.record(manager, {
        actorId: user.id,
        projectId: saved.id,
        action: AuditAction.UPDATE,
        entityType: 'Project',
        entityId: saved.id,
        safeMetadata: { name: saved.name, status: saved.status },
      });
      return saved;
    });
  }

  async remove(id: string, user: AuthUser): Promise<{ message: string }> {
    await this.dataSource.transaction(async (manager) => {
      const project = await this.lock(manager, id, user);
      await this.saveStatus(manager, project, ProjectStatus.ARCHIVED, user);
    });
    return { message: 'Project archived' };
  }

  /**
   * Deletes a project with its runs, results and evidence, for good. It must be
   * archived first, so nothing of it runs any more. Its audit log is kept.
   */
  async removePermanently(
    id: string,
    user: AuthUser,
  ): Promise<{ message: string }> {
    const files = await this.dataSource.transaction(async (manager) => {
      const project = await this.lock(manager, id, user);
      if (project.status !== ProjectStatus.ARCHIVED) {
        throw new ConflictException(
          'Archive this project before you delete it',
        );
      }
      if (project.archivedByAdmin && user.role !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'An administrator archived this project, so you cannot delete it.',
        );
      }
      const evidence = await this.evidence.find(manager, { projectId: id });
      // The database deletes everything that belongs to the project.
      await manager.delete(Project, id);
      await this.audit.record(manager, {
        actorId: user.id,
        action: AuditAction.DELETE,
        entityType: 'Project',
        entityId: id,
        safeMetadata: { name: project.name, permanent: true },
      });
      return evidence;
    });
    await this.evidence.remove(files);
    return { message: 'Project deleted' };
  }

  /** For administrators: archives or restores a project of any owner. */
  async setStatus(
    id: string,
    status: ProjectStatus,
    admin: AuthUser,
  ): Promise<Project> {
    return this.dataSource.transaction(async (manager) => {
      const project = await this.lock(manager, id);
      return this.saveStatus(manager, project, status, admin);
    });
  }

  /** The caller has locked the project. A repeated status is not audited. */
  private async saveStatus(
    manager: EntityManager,
    project: Project,
    status: ProjectStatus,
    user: AuthUser,
  ): Promise<Project> {
    const before = { ...project };
    await this.changeStatus(manager, project, status, user);
    if (
      project.status === before.status &&
      project.archivedByAdmin === before.archivedByAdmin
    ) {
      return project;
    }
    const saved = await manager.save(project);
    const archived = status === ProjectStatus.ARCHIVED;
    await this.audit.record(manager, {
      actorId: user.id,
      projectId: saved.id,
      action: archived ? AuditAction.DELETE : AuditAction.UPDATE,
      entityType: 'Project',
      entityId: saved.id,
      safeMetadata: { archived, status: saved.status },
    });
    return saved;
  }

  /** Without a user, the caller has checked who may do this. */
  private async lock(
    manager: EntityManager,
    id: string,
    user?: AuthUser,
  ): Promise<Project> {
    const project = await manager.findOne(Project, {
      where: { id },
      lock: { mode: 'for_no_key_update' },
    });
    if (!project) throw new NotFoundException('Project not found');
    if (user) this.assertCanAccess(project, user);
    return project;
  }

  /** The caller has locked the project and saves it. */
  private async changeStatus(
    manager: EntityManager,
    project: Project,
    status: ProjectStatus,
    user: AuthUser,
  ): Promise<void> {
    const isAdmin = user.role === UserRole.ADMIN;
    if (status === ProjectStatus.ACTIVE) {
      if (project.archivedByAdmin && !isAdmin) {
        throw new ForbiddenException(
          'An administrator archived this project. Only an administrator can restore it.',
        );
      }
      project.archivedByAdmin = false;
    } else {
      if (isAdmin && project.ownerId !== user.id) {
        project.archivedByAdmin = true;
      }
      if (project.status !== ProjectStatus.ARCHIVED) {
        await this.work.stopAll(manager, [project.id], user.id);
      }
    }
    project.status = status;
  }
}
