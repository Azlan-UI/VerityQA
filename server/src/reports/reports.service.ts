import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { AuthUser } from '../auth/auth.types';
import { CacheService } from '../common/redis/cache.service';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import {
  PerformanceRun,
  type PerformanceResults,
} from '../database/entities/performance-run.entity';
import { PerformanceRunStatus } from '../database/entities/performance-run.enums';
import { TestResult } from '../database/entities/test-result.entity';
import { TestRun } from '../database/entities/test-run.entity';
import { TestResultStatus } from '../database/entities/test-run.enums';
import { ProjectsService } from '../projects/projects.service';
import {
  compareEndpoints,
  compareTests,
  hadSameLoad,
  type ComparedEndpoint,
  type ComparedTest,
} from './compare-runs';
import type { CompareRunsQueryDto } from './dto/report.dto';
import {
  ReportQueries,
  type ActiveProject,
  type FrequentFailure,
  type LatestTest,
  type RecentRun,
  type ReportEnvironment,
} from './report-queries';
import {
  countByModule,
  countTests,
  describeEndpoints,
  type EndpointHealth,
  type ModuleCounts,
  type TestCounts,
} from './summarize-tests';

export type TestRunLine = Pick<
  TestRun,
  | 'id'
  | 'status'
  | 'baseUrl'
  | 'totalTests'
  | 'summaryJson'
  | 'startedAt'
  | 'completedAt'
  | 'createdAt'
> & { environmentName: string };

export type PerformanceRunLine = Pick<
  PerformanceRun,
  'id' | 'type' | 'status' | 'baseUrl' | 'createdAt'
> &
  Pick<
    PerformanceResults,
    'totals' | 'bestStep' | 'degradedAtUsers' | 'firstDegraded'
  > & { environmentName: string; virtualUsers: number };

export interface ReportSummary {
  generatedAt: Date;
  projectName: string;
  environments: ReportEnvironment[];
  /** Null when nothing has been tested yet. */
  environment: ReportEnvironment | null;
  tests: TestCounts;
  modules: ModuleCounts[];
  /** Tests whose newest result is not a pass. */
  problems: Omit<LatestTest, 'steps' | 'endpointMethod' | 'endpointPath'>[];
  endpoints: EndpointHealth[];
  totalEndpoints: number;
  performance: PerformanceRunLine | null;
}

export interface ReportHistory {
  environment: ReportEnvironment | null;
  /** The newest first. */
  testRuns: TestRunLine[];
  performanceRuns: PerformanceRunLine[];
  frequentFailures: FrequentFailure[];
}

export interface ReportOverview {
  projects: (ActiveProject & { tests: TestCounts })[];
  recentRuns: RecentRun[];
}

export interface TestRunComparison {
  from: TestRunLine;
  to: TestRunLine;
  tests: ComparedTest[];
}

export interface PerformanceComparison {
  from: PerformanceRunLine;
  to: PerformanceRunLine;
  sameLoad: boolean;
  endpoints: ComparedEndpoint[];
}

/** How far back the newest measurement of an endpoint is searched. */
const PERFORMANCE_RUNS = 20;
const OVERVIEW_PROJECTS = 6;
const OVERVIEW_RUNS = 8;
/** Short, because the worker changes runs without telling the cache. */
const OVERVIEW_SECONDS = 10;

export const overviewKey = (userId: string) => `overview:${userId}`;
const NOT_ENDED = 'Only runs that have ended with a result can be compared';

/** Reports only count stored results. They never change or guess them. */
@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(TestRun)
    private readonly testRuns: Repository<TestRun>,
    @InjectRepository(TestResult)
    private readonly results: Repository<TestResult>,
    @InjectRepository(PerformanceRun)
    private readonly performanceRuns: Repository<PerformanceRun>,
    @InjectRepository(ApiEndpoint)
    private readonly endpoints: Repository<ApiEndpoint>,
    private readonly queries: ReportQueries,
    private readonly projects: ProjectsService,
    private readonly cache: CacheService,
  ) {}

  async summarize(
    projectId: string,
    environmentId: string | undefined,
    user: AuthUser,
  ): Promise<ReportSummary> {
    const { name } = await this.projects.findOne(projectId, user);
    const { environments, environment } = await this.chooseEnvironment(
      projectId,
      environmentId,
    );
    const [tests, endpoints, runs] = await Promise.all([
      this.findLatestTests(projectId, environment),
      this.endpoints.find({
        select: { id: true, method: true, path: true },
        where: { projectId },
      }),
      this.findPerformanceRuns(projectId, environment, PERFORMANCE_RUNS),
    ]);
    return {
      generatedAt: new Date(),
      projectName: name,
      environments,
      environment,
      tests: countTests(tests),
      modules: countByModule(tests),
      problems: tests.filter(isProblem).map(toProblem),
      endpoints: describeEndpoints(endpoints, tests, runs),
      totalEndpoints: endpoints.length,
      performance: runs.length > 0 ? toPerformanceLine(runs[0]) : null,
    };
  }

  async findHistory(
    projectId: string,
    environmentId: string | undefined,
    limit: number,
    user: AuthUser,
  ): Promise<ReportHistory> {
    await this.projects.findOne(projectId, user);
    const { environment } = await this.chooseEnvironment(
      projectId,
      environmentId,
    );
    const [testRuns, performanceRuns] = await Promise.all([
      environment
        ? this.testRuns.find({
            where: {
              projectId,
              environmentId: environment.id,
              completedAt: Not(IsNull()),
            },
            order: { createdAt: 'DESC', id: 'ASC' },
            take: limit,
          })
        : [],
      this.findPerformanceRuns(projectId, environment, limit),
    ]);
    return {
      environment,
      testRuns: testRuns.map(toTestLine),
      performanceRuns: performanceRuns.map(toPerformanceLine),
      frequentFailures: await this.queries.findFrequentFailures(
        testRuns.map(({ id }) => id),
      ),
    };
  }

  /** The dashboard: the user's own projects, also for an administrator. */
  findOverview(user: AuthUser): Promise<ReportOverview> {
    return this.cache.remember(overviewKey(user.id), OVERVIEW_SECONDS, () =>
      this.loadOverview(user),
    );
  }

  private async loadOverview(user: AuthUser): Promise<ReportOverview> {
    const [projects, recentRuns] = await Promise.all([
      this.queries.findActiveProjects(user.id, OVERVIEW_PROJECTS),
      this.queries.findRecentRuns(user.id, OVERVIEW_RUNS),
    ]);
    const tests = await this.queries.findLatestTests(
      projects.map(({ id }) => id),
    );
    return {
      projects: projects.map((project) => ({
        ...project,
        tests: countTests(
          tests.filter(({ projectId }) => projectId === project.id),
        ),
      })),
      recentRuns,
    };
  }

  async compareTestRuns(
    projectId: string,
    ids: CompareRunsQueryDto,
    user: AuthUser,
  ): Promise<TestRunComparison> {
    await this.projects.findOne(projectId, user);
    const load = async (id: string) => {
      const run = await this.testRuns.findOneBy({ id, projectId });
      if (!run) throw new NotFoundException('Test run not found');
      if (!run.completedAt) throw new BadRequestException(NOT_ENDED);
      return { run, results: await this.findResults(id) };
    };
    const [from, to] = await Promise.all([load(ids.from), load(ids.to)]);
    return {
      from: toTestLine(from.run),
      to: toTestLine(to.run),
      tests: compareTests(from.results, to.results),
    };
  }

  async comparePerformanceRuns(
    projectId: string,
    ids: CompareRunsQueryDto,
    user: AuthUser,
  ): Promise<PerformanceComparison> {
    await this.projects.findOne(projectId, user);
    const load = async (id: string) => {
      const run = await this.performanceRuns.findOneBy({ id, projectId });
      if (!run) throw new NotFoundException('Performance run not found');
      if (!isJudged(run)) throw new BadRequestException(NOT_ENDED);
      return run;
    };
    const [from, to] = await Promise.all([load(ids.from), load(ids.to)]);
    return {
      from: toPerformanceLine(from),
      to: toPerformanceLine(to),
      sameLoad: hadSameLoad(from, to),
      endpoints: compareEndpoints(from, to),
    };
  }

  /** The current state of every approved test. */
  async findTests(
    projectId: string,
    environmentId: string | undefined,
    user: AuthUser,
  ): Promise<{ tests: LatestTest[]; environment: ReportEnvironment | null }> {
    await this.projects.findOne(projectId, user);
    const { environment } = await this.chooseEnvironment(
      projectId,
      environmentId,
    );
    return {
      tests: await this.findLatestTests(projectId, environment),
      environment,
    };
  }

  async findTestRun(
    id: string,
    user: AuthUser,
  ): Promise<{ run: TestRun; results: TestResult[] }> {
    const found = await this.testRuns.findOneBy({ id });
    const run = await this.projects.assertOwned(
      found,
      found?.projectId,
      user,
      'Test run not found',
    );
    return { run, results: await this.findResults(id) };
  }

  async findPerformanceRun(
    id: string,
    user: AuthUser,
  ): Promise<PerformanceRun> {
    const run = await this.performanceRuns.findOneBy({ id });
    return this.projects.assertOwned(
      run,
      run?.projectId,
      user,
      'Performance run not found',
    );
  }

  private async chooseEnvironment(projectId: string, wanted?: string) {
    const environments = await this.queries.findEnvironments(projectId);
    const environment = wanted
      ? environments.find(({ id }) => id === wanted)
      : environments[0];
    if (wanted && !environment) {
      throw new NotFoundException('This environment has no runs');
    }
    return { environments, environment: environment ?? null };
  }

  private async findLatestTests(
    projectId: string,
    environment: ReportEnvironment | null,
  ): Promise<LatestTest[]> {
    const tests = await this.queries.findLatestTests(
      [projectId],
      environment?.id,
    );
    if (environment) return tests;
    // Runs of a deleted environment belong to no report.
    return tests.map((test) => ({
      ...test,
      status: null,
      errorSummary: null,
      durationMs: null,
      testRunId: null,
      testedAt: null,
    }));
  }

  private async findPerformanceRuns(
    projectId: string,
    environment: ReportEnvironment | null,
    take: number,
  ): Promise<JudgedRun[]> {
    if (!environment) return [];
    const runs = await this.performanceRuns.find({
      where: {
        projectId,
        environmentId: environment.id,
        status: In([PerformanceRunStatus.PASSED, PerformanceRunStatus.FAILED]),
      },
      order: { createdAt: 'DESC', id: 'ASC' },
      take,
    });
    return runs.filter(isJudged);
  }

  private findResults(testRunId: string): Promise<TestResult[]> {
    return this.results.find({
      where: { testRunId },
      order: { position: 'ASC' },
    });
  }
}

type JudgedRun = PerformanceRun & { resultsJson: PerformanceResults };

const isJudged = (run: PerformanceRun): run is JudgedRun =>
  run.resultsJson !== null &&
  (run.status === PerformanceRunStatus.PASSED ||
    run.status === PerformanceRunStatus.FAILED);

const isProblem = ({ status }: LatestTest) =>
  status !== null && status !== TestResultStatus.PASSED;

const toProblem = (test: LatestTest): ReportSummary['problems'][number] => ({
  testCaseId: test.testCaseId,
  projectId: test.projectId,
  title: test.title,
  module: test.module,
  type: test.type,
  priority: test.priority,
  status: test.status,
  errorSummary: test.errorSummary,
  durationMs: test.durationMs,
  testRunId: test.testRunId,
  testedAt: test.testedAt,
});

const toTestLine = (run: TestRun): TestRunLine => ({
  id: run.id,
  status: run.status,
  baseUrl: run.baseUrl,
  totalTests: run.totalTests,
  summaryJson: run.summaryJson,
  startedAt: run.startedAt,
  completedAt: run.completedAt,
  createdAt: run.createdAt,
  environmentName: run.configJson.environmentName,
});

const toPerformanceLine = (run: JudgedRun): PerformanceRunLine => ({
  id: run.id,
  type: run.type,
  status: run.status,
  baseUrl: run.baseUrl,
  createdAt: run.createdAt,
  environmentName: run.configJson.environmentName,
  virtualUsers: run.configJson.virtualUsers,
  totals: run.resultsJson.totals,
  bestStep: run.resultsJson.bestStep,
  degradedAtUsers: run.resultsJson.degradedAtUsers,
  firstDegraded: run.resultsJson.firstDegraded,
});
