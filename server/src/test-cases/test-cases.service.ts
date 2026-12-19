import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Not, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { AuditAction } from '../database/entities/audit-action.enum';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { Requirement } from '../database/entities/requirement.entity';
import { RequirementStatus } from '../database/entities/requirement.enums';
import { TestCase } from '../database/entities/test-case.entity';
import { TestCaseStatus } from '../database/entities/test-case.enums';
import type { Paginated } from '../discovery/discovery.service';
import { ProjectsService } from '../projects/projects.service';
import {
  CreateTestCaseDto,
  ListTestCasesQueryDto,
  RejectTestCaseDto,
  UpdateTestCaseDto,
} from './dto/test-case.dto';
import { findMissingParts, findPlanProblems, tidyPlan } from './plan-rules';

export type TestCaseView = Omit<
  TestCase,
  | 'project'
  | 'requirement'
  | 'planningRun'
  | 'targetPage'
  | 'targetEndpoint'
  | 'reviewedBy'
  | 'createdBy'
>;
export type TestCaseDetails = TestCaseView & {
  /** The page or endpoint the test is based on, if it still exists. */
  evidence: { kind: 'PAGE' | 'ENDPOINT'; label: string }[];
  /** Why it cannot be approved yet. */
  missing: string[];
};

const NOT_FOUND = 'Test case not found';

@Injectable()
export class TestCasesService {
  constructor(
    @InjectRepository(TestCase)
    private readonly testCases: Repository<TestCase>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly audit: AuditService,
  ) {}

  async create(
    projectId: string,
    dto: CreateTestCaseDto,
    user: AuthUser,
  ): Promise<TestCaseDetails> {
    await this.projects.findOne(projectId, user);
    const saved = await this.dataSource.transaction(async (manager) => {
      const testCase = manager.create(TestCase, {
        projectId,
        requirementId: dto.requirementId ?? null,
        createdById: user.id,
        preconditionsJson: [],
        inputDataJson: [],
        stepsJson: [],
        assertionsJson: [],
        assumptionsJson: [],
      });
      this.applyChanges(testCase, dto);
      await this.assertEvidence(manager, testCase);
      await this.assertInScope(manager, testCase);
      const { id } = await manager.save(testCase);
      const created = await manager.findOneByOrFail(TestCase, { id });
      await this.record(manager, AuditAction.CREATE, created, user);
      return created;
    });
    return this.toDetails(saved);
  }

  async findAll(
    projectId: string,
    query: ListTestCasesQueryDto,
    user: AuthUser,
  ): Promise<Paginated<TestCaseView>> {
    await this.projects.findOne(projectId, user);
    const { search, page, limit, status, ...filters } = query;
    const qb = this.testCases.createQueryBuilder('testCase').where({
      projectId,
      status: status ?? Not(TestCaseStatus.ARCHIVED),
      ...Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value !== undefined),
      ),
    });
    if (search) {
      qb.andWhere(
        '(testCase.title ILIKE :search OR testCase.description ILIKE :search)',
        { search: `%${search.replace(/[\\%_]/g, '\\$&')}%` },
      );
    }
    const [items, total] = await qb
      .orderBy('testCase.createdAt', 'DESC')
      .addOrderBy('testCase.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<TestCaseDetails> {
    return this.toDetails(await this.load(id, user));
  }

  /** An edited test has to be reviewed again. */
  async update(
    id: string,
    dto: UpdateTestCaseDto,
    user: AuthUser,
  ): Promise<TestCaseDetails> {
    const saved = await this.change(id, user, async (testCase, manager) => {
      this.applyChanges(testCase, dto);
      await this.assertEvidence(manager, testCase);
      await this.assertInScope(manager, testCase);
      Object.assign(testCase, {
        status: TestCaseStatus.DRAFT,
        rejectionReason: null,
        reviewedAt: null,
        reviewedById: null,
      });
    });
    return this.toDetails(saved);
  }

  async approve(id: string, user: AuthUser): Promise<TestCaseDetails> {
    const saved = await this.change(id, user, async (testCase, manager) => {
      if (testCase.status === TestCaseStatus.APPROVED) return false;
      const [missing] = findMissingParts(toPlan(testCase));
      if (missing) throw new ConflictException(`${missing} before approving`);
      await this.assertInScope(manager, testCase);
      Object.assign(testCase, {
        status: TestCaseStatus.APPROVED,
        rejectionReason: null,
        reviewedAt: new Date(),
        reviewedById: user.id,
      });
    });
    return this.toDetails(saved);
  }

  async reject(
    id: string,
    { reason }: RejectTestCaseDto,
    user: AuthUser,
  ): Promise<TestCaseDetails> {
    const saved = await this.change(id, user, (testCase) => {
      Object.assign(testCase, {
        status: TestCaseStatus.REJECTED,
        rejectionReason: reason || null,
        reviewedAt: new Date(),
        reviewedById: user.id,
      });
    });
    return this.toDetails(saved);
  }

  /** Kept as a record, because past results refer to it. */
  async archive(id: string, user: AuthUser): Promise<{ message: string }> {
    const testCase = await this.load(id, user);
    if (testCase.status !== TestCaseStatus.ARCHIVED) {
      await this.change(
        id,
        user,
        (item) => {
          item.status = TestCaseStatus.ARCHIVED;
        },
        AuditAction.DELETE,
      );
    }
    return { message: 'Test case archived' };
  }

  private async load(id: string, user: AuthUser): Promise<TestCase> {
    const testCase = await this.testCases.findOneBy({ id });
    if (!testCase) throw new NotFoundException(NOT_FOUND);
    try {
      await this.projects.findOne(testCase.projectId, user);
    } catch (error) {
      // The same answer as for an ID that does not exist.
      if (error instanceof NotFoundException) {
        throw new NotFoundException(NOT_FOUND);
      }
      throw error;
    }
    return testCase;
  }

  /** Locks, changes, saves and audits. Return false to change nothing. */
  private async change(
    id: string,
    user: AuthUser,
    apply: (
      testCase: TestCase,
      manager: EntityManager,
    ) => Promise<false | void> | false | void,
    action = AuditAction.UPDATE,
  ): Promise<TestCase> {
    await this.load(id, user);
    return this.dataSource.transaction(async (manager) => {
      const testCase = await manager.findOneOrFail(TestCase, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (testCase.status === TestCaseStatus.ARCHIVED) {
        throw new ConflictException('This test case is archived');
      }
      if ((await apply(testCase, manager)) === false) return testCase;
      await manager.save(testCase);
      await this.record(manager, action, testCase, user);
      return testCase;
    });
  }

  private applyChanges(
    testCase: TestCase,
    dto: CreateTestCaseDto | UpdateTestCaseDto,
  ): void {
    testCase.module = dto.module ?? testCase.module;
    testCase.title = dto.title ?? testCase.title;
    testCase.type = dto.type ?? testCase.type;
    testCase.priority = dto.priority ?? testCase.priority;
    testCase.preconditionsJson =
      dto.preconditions ?? testCase.preconditionsJson;
    if (dto.description !== undefined) {
      testCase.description = dto.description || null;
    }
    if (dto.expectedResult !== undefined) {
      testCase.expectedResult = dto.expectedResult || null;
    }
    if (dto.targetPageId !== undefined) {
      testCase.targetPageId = dto.targetPageId;
    }
    if (dto.targetEndpointId !== undefined) {
      testCase.targetEndpointId = dto.targetEndpointId;
    }
    const current = toPlan(testCase);
    const plan = tidyPlan({
      inputData: dto.inputData ?? current.inputData,
      steps: dto.steps ?? current.steps,
      assertions: dto.assertions ?? current.assertions,
    });
    const problems = findPlanProblems(plan);
    if (problems.length > 0) throw new BadRequestException(problems);
    testCase.inputDataJson = plan.inputData;
    testCase.stepsJson = plan.steps;
    testCase.assertionsJson = plan.assertions;
  }

  private async assertEvidence(
    manager: EntityManager,
    { projectId, targetPageId, targetEndpointId }: TestCase,
  ): Promise<void> {
    const found = await Promise.all([
      !targetPageId ||
        manager.existsBy(DiscoveredPage, { id: targetPageId, projectId }),
      !targetEndpointId ||
        manager.existsBy(ApiEndpoint, { id: targetEndpointId, projectId }),
    ]);
    if (found.includes(false)) {
      throw new BadRequestException(
        'The target page or endpoint is not part of this project',
      );
    }
  }

  /** A test for a requirement stays inside that requirement's approved scope. */
  private async assertInScope(
    manager: EntityManager,
    { projectId, requirementId, module }: TestCase,
  ): Promise<void> {
    if (!requirementId) return;
    const requirement = await manager.findOneBy(Requirement, {
      id: requirementId,
      projectId,
    });
    if (!requirement) throw new BadRequestException('Requirement not found');
    if (requirement.status !== RequirementStatus.APPROVED) {
      throw new ConflictException("Approve the requirement's scope first");
    }
    if (!requirement.modules.includes(module)) {
      throw new ConflictException(
        `${module} is not in the requirement's approved scope`,
      );
    }
  }

  private async toDetails(testCase: TestCase): Promise<TestCaseDetails> {
    const { targetPageId, targetEndpointId } = testCase;
    const [page, endpoint] = await Promise.all([
      targetPageId
        ? this.dataSource
            .getRepository(DiscoveredPage)
            .findOneBy({ id: targetPageId })
        : null,
      targetEndpointId
        ? this.dataSource
            .getRepository(ApiEndpoint)
            .findOneBy({ id: targetEndpointId })
        : null,
    ]);
    return {
      ...testCase,
      evidence: [
        ...(page ? [{ kind: 'PAGE' as const, label: page.path }] : []),
        ...(endpoint
          ? [
              {
                kind: 'ENDPOINT' as const,
                label: `${endpoint.method} ${endpoint.path}`,
              },
            ]
          : []),
      ],
      missing: findMissingParts(toPlan(testCase)),
    };
  }

  /** Leaves out the steps and data, which may contain anything. */
  private async record(
    manager: EntityManager,
    action: AuditAction,
    testCase: TestCase,
    user: AuthUser,
  ): Promise<void> {
    const { status, module, type, generatedBy } = testCase;
    await this.audit.record(manager, {
      actorId: user.id,
      projectId: testCase.projectId,
      action,
      entityType: 'TestCase',
      entityId: testCase.id,
      safeMetadata: { status, module, type, generatedBy },
    });
  }
}

const toPlan = (testCase: TestCase) => ({
  inputData: testCase.inputDataJson,
  steps: testCase.stepsJson,
  assertions: testCase.assertionsJson,
});
