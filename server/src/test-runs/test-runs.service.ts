import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import type { Readable } from 'node:stream';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { AnalysisRequests } from '../ai-analysis/analysis-requests.service';
import { ArtifactStore } from '../artifacts/artifact-store';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { ConnectionsService } from '../connections/connections.service';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { AuditAction } from '../database/entities/audit-action.enum';
import { ConnectionKind } from '../database/entities/connection.enums';
import { EnvironmentType } from '../database/entities/environment.enums';
import { EvidenceArtifact } from '../database/entities/evidence-artifact.entity';
import { RequirementStatus } from '../database/entities/requirement.enums';
import { TestCase } from '../database/entities/test-case.entity';
import {
  StepAction,
  TestCaseStatus,
} from '../database/entities/test-case.enums';
import {
  TestResult,
  type TestSnapshot,
} from '../database/entities/test-result.entity';
import { TestRun } from '../database/entities/test-run.entity';
import {
  TestResultStatus,
  TestRunStatus,
} from '../database/entities/test-run.enums';
import type { Paginated } from '../discovery/discovery.service';
import { addJob } from '../jobs/add-job';
import { TEST_RUN_QUEUE, type TestRunJob } from '../jobs/queues';
import { ProjectWork } from '../projects/project-work';
import { ProjectsService } from '../projects/projects.service';
import { ListTestRunsQueryDto, StartTestRunDto } from './dto/test-run.dto';
import { ACTIVE, ACTIVE_STATUSES, closeRun } from './run-closing';
import { RUN_LIMITS } from './run-limits';

export type TestRunView = Omit<
  TestRun,
  'connection' | 'environment' | 'createdBy'
>;
export type EvidenceView = Omit<
  EvidenceArtifact,
  'testResult' | 'performanceRun' | 'storagePath'
>;
export type TestResultView = Omit<
  TestResult,
  'testRun' | 'testCase' | 'evidence'
> & { evidence: EvidenceView[] };
export interface StartedTestRun extends TestRunView {
  /** Approved tests that match the choice but cannot run here. */
  leftOut: { title: string; reason: string }[];
}

const QUEUE_PROBLEM = 'The job queue is not available. Try again later.';

@Injectable()
export class TestRunsService {
  private readonly logger = new Logger(TestRunsService.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runs: Repository<TestRun>,
    @InjectRepository(TestResult)
    private readonly results: Repository<TestResult>,
    @InjectQueue(TEST_RUN_QUEUE)
    private readonly queue: Queue<TestRunJob>,
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    private readonly connections: ConnectionsService,
    private readonly audit: AuditService,
    private readonly store: ArtifactStore,
    private readonly analysis: AnalysisRequests,
    work: ProjectWork,
  ) {
    work.register(async (manager, projectIds, actorId) => {
      const runs = await manager.find(TestRun, {
        where: { projectId: In(projectIds), status: ACTIVE },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      for (const run of runs) await this.stop(manager, run, actorId);
    });
  }

  /** Queues the run and returns at once; the worker process does the rest. */
  async start(
    projectId: string,
    dto: StartTestRunDto,
    user: AuthUser,
  ): Promise<StartedTestRun> {
    await this.projects.findOne(projectId, user);
    if (dto.testCaseIds && (dto.modules?.length || dto.types?.length)) {
      throw new BadRequestException(
        'Choose tests either one by one or by module and type',
      );
    }
    const started = await this.createRun(projectId, dto, user);
    try {
      await addJob(this.queue, 'run', started.id, { runId: started.id });
    } catch (error) {
      this.logger.error(`Could not queue run ${started.id}: ${String(error)}`);
      await this.dataSource.transaction(async (manager) => {
        const run = await this.lockRun(manager, started.id);
        if (run?.status !== TestRunStatus.QUEUED) return;
        await closeRun(manager, run, {
          status: TestRunStatus.ERROR,
          errorSummary: QUEUE_PROBLEM,
          skipReason: 'The run could not start',
        });
      });
      throw new ServiceUnavailableException(QUEUE_PROBLEM);
    }
    return started;
  }

  async findAll(
    projectId: string,
    { status, page, limit }: ListTestRunsQueryDto,
    user: AuthUser,
  ): Promise<Paginated<TestRunView>> {
    await this.projects.findOne(projectId, user);
    const [items, total] = await this.runs.findAndCount({
      where: { projectId, status },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async findOne(id: string, user: AuthUser): Promise<TestRunView> {
    const run = await this.runs.findOneBy({ id });
    return this.projects.assertOwned(
      run,
      run?.projectId,
      user,
      'Test run not found',
    );
  }

  /** In the order of the run. Tests that have not ended have no status. */
  async findResults(id: string, user: AuthUser): Promise<TestResultView[]> {
    await this.findOne(id, user);
    return this.results.find({
      where: { testRunId: id },
      relations: { evidence: true },
      order: { position: 'ASC', evidence: { kind: 'ASC' } },
    });
  }

  /** The worker notices within about a second and stops the current test. */
  async cancel(id: string, user: AuthUser): Promise<TestRunView> {
    await this.findOne(id, user);
    return this.dataSource.transaction(async (manager) => {
      const run = await this.lockRun(manager, id);
      if (!run) throw new NotFoundException('Test run not found');
      if (!ACTIVE_STATUSES.includes(run.status)) {
        throw new ConflictException('This test run has already ended');
      }
      await this.stop(manager, run, user.id);
      return run;
    });
  }

  async openEvidence(
    id: string,
    user: AuthUser,
  ): Promise<{ artifact: EvidenceArtifact; content: Readable }> {
    const artifact = await this.dataSource
      .getRepository(EvidenceArtifact)
      .createQueryBuilder('artifact')
      .addSelect('artifact.storagePath')
      .leftJoinAndSelect('artifact.testResult', 'result')
      .leftJoinAndSelect('result.testRun', 'run')
      .leftJoinAndSelect('artifact.performanceRun', 'performanceRun')
      .where('artifact.id = :id', { id })
      .getOne();
    const missing = 'This evidence does not exist or was deleted';
    const { projectId } =
      artifact?.testResult?.testRun ?? artifact?.performanceRun ?? {};
    const found = await this.projects.assertOwned(
      artifact,
      projectId,
      user,
      missing,
    );
    const content = await this.store.read(found.storagePath);
    if (!content) throw new NotFoundException(missing);
    return { artifact: found, content };
  }

  /** Asks the local AI model for an opinion. It never changes the result. */
  async requestAnalysis(id: string, user: AuthUser): Promise<TestResultView> {
    const current = await this.results.findOne({
      where: { id },
      relations: { testRun: true },
    });
    const { projectId } = await this.projects.assertOwned(
      current?.testRun,
      current?.testRun.projectId,
      user,
      'Test result not found',
    );
    const saved = await this.analysis.request(
      'TestResult',
      id,
      { projectId, actorId: user.id },
      (result) => {
        if (
          result.status !== TestResultStatus.FAILED &&
          result.status !== TestResultStatus.INCONCLUSIVE
        ) {
          throw new ConflictException(
            'Only a failed or inconclusive test can be explained',
          );
        }
      },
    );
    const evidence = await this.dataSource
      .getRepository(EvidenceArtifact)
      .find({ where: { testResultId: id }, order: { kind: 'ASC' } });
    return { ...saved, evidence };
  }

  private async stop(manager: EntityManager, run: TestRun, actorId: string) {
    const previousStatus = run.status;
    await closeRun(manager, run, {
      status: TestRunStatus.CANCELLED,
      skipReason: 'The run was cancelled',
    });
    await this.audit.record(manager, {
      actorId,
      projectId: run.projectId,
      action: AuditAction.UPDATE,
      entityType: 'TestRun',
      entityId: run.id,
      safeMetadata: { status: run.status, previousStatus },
    });
  }

  private async createRun(
    projectId: string,
    dto: StartTestRunDto,
    user: AuthUser,
  ): Promise<StartedTestRun> {
    const { connectionId, environmentId } = dto;
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.projects.lockActive(manager, projectId);
        const connection = await this.connections.lockActive(
          manager,
          projectId,
          connectionId,
        );
        const environment = await this.connections.findRunnable(manager, dto);
        const { tests, leftOut } = await this.selectTests(
          manager,
          connection,
          dto,
        );
        const { id } = await manager.save(
          manager.create(TestRun, {
            projectId,
            connectionId,
            environmentId,
            baseUrl: environment.baseUrl,
            scopeJson: {
              modules: dto.modules ?? [],
              types: dto.types ?? [],
              picked: !!dto.testCaseIds,
            },
            configJson: {
              environmentName: environment.name,
              environmentType: environment.type,
              browser: 'chromium',
              testTimeoutMs: RUN_LIMITS.testTimeoutMs,
              runTimeoutMs: RUN_LIMITS.runTimeoutMs,
              technicalRetries: RUN_LIMITS.technicalRetries,
            },
            totalTests: tests.length,
            createdById: user.id,
          }),
        );
        await manager.insert(
          TestResult,
          tests.map((test, position) => ({
            testRunId: id,
            testCaseId: test.id,
            position,
            snapshotJson: toSnapshot(test),
          })),
        );
        await this.audit.record(manager, {
          actorId: user.id,
          projectId,
          action: AuditAction.CREATE,
          entityType: 'TestRun',
          entityId: id,
          safeMetadata: {
            connectionId,
            environmentId,
            environmentType: environment.type,
            tests: tests.length,
            ...(environment.type === EnvironmentType.PRODUCTION && {
              productionConfirmed: true,
            }),
          },
        });
        const run = await manager.findOneByOrFail(TestRun, { id });
        return { ...run, leftOut };
      });
    } catch (error) {
      const { constraint } =
        error instanceof QueryFailedError
          ? (error.driverError as { constraint?: string })
          : {};
      if (constraint === 'UQ_test_runs_active_environment') {
        throw new ConflictException(
          'A test run is already waiting or running for this environment',
        );
      }
      throw error;
    }
  }

  /** Only approved tests that are still in scope and fit the target. */
  private async selectTests(
    manager: EntityManager,
    connection: ApplicationConnection,
    { testCaseIds, modules, types }: StartTestRunDto,
  ): Promise<{ tests: TestCase[]; leftOut: StartedTestRun['leftOut'] }> {
    const found = await manager.find(TestCase, {
      where: {
        projectId: connection.projectId,
        ...(testCaseIds
          ? { id: In(testCaseIds) }
          : {
              status: TestCaseStatus.APPROVED,
              ...(modules?.length && { module: In(modules) }),
              ...(types?.length && { type: In(types) }),
            }),
      },
      relations: { requirement: true, targetPage: true, targetEndpoint: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    if (testCaseIds && found.length !== testCaseIds.length) {
      throw new BadRequestException('A chosen test case does not exist');
    }
    const checked = found.map((test) => ({
      test,
      reason: whyNot(test, connection),
    }));
    const leftOut = checked.flatMap(({ test: { title }, reason }) =>
      reason ? [{ title, reason }] : [],
    );
    // Tests that were picked by name must not disappear silently.
    if (testCaseIds && leftOut.length > 0) {
      throw new ConflictException(
        leftOut.map(({ title, reason }) => `"${title}": ${reason}`),
      );
    }
    const tests = checked.flatMap(({ test, reason }) => (reason ? [] : [test]));
    if (tests.length === 0) {
      throw new ConflictException(
        leftOut.length > 0
          ? `None of the ${leftOut.length} matching tests can run here. ${leftOut[0].reason}`
          : 'There are no approved test cases to run',
      );
    }
    if (tests.length > RUN_LIMITS.maxTests) {
      throw new BadRequestException(
        `${tests.length} tests match, and a run can have ${RUN_LIMITS.maxTests}. Choose fewer modules or types.`,
      );
    }
    return { tests, leftOut };
  }

  private lockRun(manager: EntityManager, id: string) {
    return manager.findOne(TestRun, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }
}

function whyNot(
  test: TestCase,
  { id: connectionId, kind }: ApplicationConnection,
): string | null {
  if (test.status !== TestCaseStatus.APPROVED) return 'It is not approved';
  const { requirement } = test;
  if (
    requirement &&
    (requirement.status !== RequirementStatus.APPROVED ||
      !requirement.modules.includes(test.module))
  ) {
    return `${test.module} is not in its requirement's approved scope`;
  }
  const source = test.targetPage ?? test.targetEndpoint;
  if (source && source.connectionId !== connectionId) {
    return 'It belongs to another connection';
  }
  const isApi = test.stepsJson[0].action === StepAction.REQUEST;
  if (!isApi && kind === ConnectionKind.API) {
    return 'It needs a website, and this connection is an API';
  }
  return null;
}

const toSnapshot = (test: TestCase): TestSnapshot => ({
  title: test.title,
  module: test.module,
  type: test.type,
  priority: test.priority,
  preconditions: test.preconditionsJson,
  inputData: test.inputDataJson,
  steps: test.stepsJson,
  assertions: test.assertionsJson,
  expectedResult: test.expectedResult,
});
