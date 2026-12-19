import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Not, Repository } from 'typeorm';
import { ApiImportsService } from '../api-imports/api-imports.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { AuditAction } from '../database/entities/audit-action.enum';
import { Requirement } from '../database/entities/requirement.entity';
import {
  ApplicationModule,
  RequirementStatus,
} from '../database/entities/requirement.enums';
import {
  DiscoveryService,
  type Paginated,
} from '../discovery/discovery.service';
import { ProjectsService } from '../projects/projects.service';
import {
  CreateRequirementDto,
  ListRequirementsQueryDto,
  UpdateRequirementDto,
} from './dto/requirement.dto';
import {
  analyseScope,
  groupEvidence,
  type Inventory,
  type ModuleEvidence,
  type ScopeAnalysis,
} from './scope-analysis';
import { approvalBlocker, findSuggestions } from './scope-rules';

export type RequirementView = Omit<
  Requirement,
  'project' | 'createdBy' | 'approvedBy'
> & {
  /** Modules the text implies that still need the developer's decision. */
  suggestedModules: ApplicationModule[];
};
export type RequirementDetails = RequirementView & { analysis: ScopeAnalysis };

const sameItems = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

const toView = (requirement: Requirement): RequirementView => ({
  ...requirement,
  suggestedModules:
    requirement.status === RequirementStatus.DRAFT
      ? findSuggestions(requirement).map(({ module }) => module)
      : [],
});

@Injectable()
export class RequirementsService {
  constructor(
    @InjectRepository(Requirement)
    private readonly requirements: Repository<Requirement>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly discovery: DiscoveryService,
    private readonly apiImports: ApiImportsService,
    private readonly audit: AuditService,
  ) {}

  async create(
    projectId: string,
    dto: CreateRequirementDto,
    user: AuthUser,
  ): Promise<RequirementDetails> {
    await this.projects.findOne(projectId, user);
    const saved = await this.dataSource.transaction(async (manager) => {
      const { id } = await manager.save(
        manager.create(Requirement, {
          projectId,
          description: dto.description,
          modules: dto.modules ?? [],
          testTypes: dto.testTypes,
          createdById: user.id,
        }),
      );
      const requirement = await manager.findOneByOrFail(Requirement, { id });
      await this.record(manager, AuditAction.CREATE, requirement, user);
      return requirement;
    });
    return this.withAnalysis(saved);
  }

  async findAll(
    projectId: string,
    { status, search, page, limit }: ListRequirementsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<RequirementView>> {
    await this.projects.findOne(projectId, user);
    const qb = this.requirements
      .createQueryBuilder('requirement')
      .where({ projectId, status: status ?? Not(RequirementStatus.ARCHIVED) });
    if (search) {
      qb.andWhere('requirement.description ILIKE :search', {
        search: `%${search.replace(/[\\%_]/g, '\\$&')}%`,
      });
    }
    const [items, total] = await qb
      .orderBy('requirement.createdAt', 'DESC')
      .addOrderBy('requirement.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items: items.map(toView), total, page, limit };
  }

  async findOne(
    projectId: string,
    id: string,
    user: AuthUser,
  ): Promise<RequirementDetails> {
    await this.projects.findOne(projectId, user);
    const requirement = await this.requirements.findOneBy({ id, projectId });
    if (!requirement) throw new NotFoundException('Requirement not found');
    return this.withAnalysis(requirement);
  }

  /** A changed scope has to be approved again. */
  async update(
    projectId: string,
    id: string,
    dto: UpdateRequirementDto,
    user: AuthUser,
  ): Promise<RequirementDetails> {
    await this.projects.findOne(projectId, user);
    const saved = await this.dataSource.transaction(async (manager) => {
      const requirement = await this.lockActive(manager, projectId, id);
      const modules = dto.modules ?? requirement.modules;
      const declinedModules =
        dto.declinedModules ??
        requirement.declinedModules.filter((m) => !modules.includes(m));
      if (declinedModules.some((module) => modules.includes(module))) {
        throw new BadRequestException(
          'A module cannot be both selected and left out',
        );
      }
      const next = {
        description: dto.description ?? requirement.description,
        modules,
        declinedModules,
        testTypes: dto.testTypes ?? requirement.testTypes,
      };
      if (
        next.description === requirement.description &&
        sameItems(next.modules, requirement.modules) &&
        sameItems(next.declinedModules, requirement.declinedModules) &&
        sameItems(next.testTypes, requirement.testTypes)
      ) {
        return requirement;
      }
      Object.assign(requirement, next, {
        status: RequirementStatus.DRAFT,
        approvedAt: null,
        approvedById: null,
      });
      await manager.save(requirement);
      await this.record(manager, AuditAction.UPDATE, requirement, user);
      return requirement;
    });
    return this.withAnalysis(saved);
  }

  /** The gate: nothing is approved while a suggestion is unanswered. */
  async approve(
    projectId: string,
    id: string,
    user: AuthUser,
  ): Promise<RequirementDetails> {
    await this.projects.findOne(projectId, user);
    const saved = await this.dataSource.transaction(async (manager) => {
      const requirement = await this.lockActive(manager, projectId, id);
      if (requirement.status === RequirementStatus.APPROVED) return requirement;
      const blocker = approvalBlocker(requirement);
      if (blocker) throw new ConflictException(blocker);
      requirement.status = RequirementStatus.APPROVED;
      requirement.approvedAt = new Date();
      requirement.approvedById = user.id;
      await manager.save(requirement);
      await this.record(manager, AuditAction.UPDATE, requirement, user);
      return requirement;
    });
    return this.withAnalysis(saved);
  }

  /** Kept as a record, because later test cases refer to it. */
  async archive(
    projectId: string,
    id: string,
    user: AuthUser,
  ): Promise<{ message: string }> {
    await this.projects.findOne(projectId, user);
    await this.dataSource.transaction(async (manager) => {
      const requirement = await this.lock(manager, projectId, id);
      if (requirement.status === RequirementStatus.ARCHIVED) return;
      requirement.status = RequirementStatus.ARCHIVED;
      await manager.save(requirement);
      await this.record(manager, AuditAction.DELETE, requirement, user);
    });
    return { message: 'Requirement archived' };
  }

  async findModules(
    projectId: string,
    user: AuthUser,
  ): Promise<ModuleEvidence[]> {
    await this.projects.findOne(projectId, user);
    return groupEvidence(await this.inventory(projectId));
  }

  private async inventory(projectId: string): Promise<Inventory> {
    const [pages, endpoints] = await Promise.all([
      this.discovery.findEvidence(projectId),
      this.apiImports.findEvidence(projectId),
    ]);
    return { pages, endpoints };
  }

  /** Compared on every read, so new discoveries count immediately. */
  private async withAnalysis(
    requirement: Requirement,
  ): Promise<RequirementDetails> {
    const inventory = await this.inventory(requirement.projectId);
    return {
      ...toView(requirement),
      analysis: analyseScope(requirement, inventory),
    };
  }

  private async lock(
    manager: EntityManager,
    projectId: string,
    id: string,
  ): Promise<Requirement> {
    const requirement = await manager.findOne(Requirement, {
      where: { id, projectId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!requirement) throw new NotFoundException('Requirement not found');
    return requirement;
  }

  private async lockActive(
    manager: EntityManager,
    projectId: string,
    id: string,
  ): Promise<Requirement> {
    const requirement = await this.lock(manager, projectId, id);
    if (requirement.status === RequirementStatus.ARCHIVED) {
      throw new ConflictException('This requirement is archived');
    }
    return requirement;
  }

  /** Leaves out the description, which may contain anything. */
  private async record(
    manager: EntityManager,
    action: AuditAction,
    requirement: Requirement,
    user: AuthUser,
  ): Promise<void> {
    const { status, modules, declinedModules, testTypes } = requirement;
    await this.audit.record(manager, {
      actorId: user.id,
      projectId: requirement.projectId,
      action,
      entityType: 'Requirement',
      entityId: requirement.id,
      safeMetadata: { status, modules, declinedModules, testTypes },
    });
  }
}
