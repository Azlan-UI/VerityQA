import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Project } from '../database/entities/project.entity';
import { ProjectStatus } from '../database/entities/project-status.enum';
import { AuthUser } from '../auth/auth.types';
import { UserRole } from '../database/entities/user-role.enum';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../database/entities/audit-action.enum';

export interface PaginatedProjects {
  items: Project[];
  total: number;
  page: number;
  limit: number;
}

/** Escapes LIKE/ILIKE wildcards so user input matches literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private canAccessAll(user: AuthUser): boolean {
    return user.role === UserRole.ADMIN;
  }

  private assertCanAccess(project: Project, user: AuthUser): void {
    if (this.canAccessAll(user)) return;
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
    const qb = this.projects.createQueryBuilder('project');

    if (!this.canAccessAll(user)) {
      qb.andWhere('project.ownerId = :ownerId', { ownerId: user.id });
    }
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

  async update(
    id: string,
    dto: UpdateProjectDto,
    user: AuthUser,
  ): Promise<Project> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Project);
      const project = await repo.findOne({ where: { id } });
      if (!project) throw new NotFoundException('Project not found');
      this.assertCanAccess(project, user);

      if (dto.name !== undefined) project.name = dto.name.trim();
      if (dto.description !== undefined)
        project.description = dto.description?.trim() || null;
      if (dto.status !== undefined) project.status = dto.status;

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
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Project);
      const project = await repo.findOne({ where: { id } });
      if (!project) throw new NotFoundException('Project not found');
      this.assertCanAccess(project, user);
      if (project.status === ProjectStatus.ARCHIVED) {
        // Idempotent: archiving again changes nothing and is not re-audited.
        return { message: 'Project archived' };
      }

      // Archive semantics: soft status change rather than hard delete by default
      project.status = ProjectStatus.ARCHIVED;
      const saved = await repo.save(project);
      await this.audit.record(manager, {
        actorId: user.id,
        projectId: saved.id,
        action: AuditAction.DELETE,
        entityType: 'Project',
        entityId: saved.id,
        safeMetadata: { archived: true, status: saved.status },
      });
      return { message: 'Project archived' };
    });
  }
}
