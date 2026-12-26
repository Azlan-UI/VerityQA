import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import type {
  LoadStats,
  PerformanceResults,
} from '../src/database/entities/performance-run.entity';
import { PerformanceRun } from '../src/database/entities/performance-run.entity';
import { PerformanceRunStatus } from '../src/database/entities/performance-run.enums';
import { TestCase } from '../src/database/entities/test-case.entity';
import { TestResult } from '../src/database/entities/test-result.entity';
import { TestRun } from '../src/database/entities/test-run.entity';
import {
  TestResultStatus,
  TestRunStatus,
} from '../src/database/entities/test-run.enums';
import type {
  PerformanceComparison,
  ReportHistory,
  ReportOverview,
  ReportSummary,
  TestRunComparison,
} from '../src/reports/reports.service';
import { configureApp } from '../src/setup-app';
import { closeRun } from '../src/test-runs/run-closing';
import { resetTestDatabase } from './utils/reset-test-db';

jest.setTimeout(60_000);

const { PASSED, FAILED, BLOCKED } = TestResultStatus;

describe('Reports (e2e)', () => {
  let app: INestApplication<App>;
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const suffix = Date.now();
  let owner = '';
  let stranger = '';
  let projectId = '';
  let connectionId = '';
  let staging = '';
  let testing = '';
  const tests: Record<string, string> = {};
  const runs: Record<string, string> = {};
  let clock = 0;

  const http = () => request(app.getHttpServer());
  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });
  const post = async (path: string, body: object = {}, expected = 201) => {
    const res = await http().post(path).set(auth()).send(body).expect(expected);
    return res.body as { id: string };
  };
  const reports = (path: string) =>
    `/api/projects/${projectId}/reports/${path}`;
  const get = async <T>(path: string) => {
    const res = await http().get(path).set(auth()).expect(200);
    return res.body as T;
  };
  /** Every run is a minute newer than the one before. */
  const nextTime = () => new Date(suffix + (clock += 1) * 60_000);

  const addTest = async (name: string, module: string, path: string) => {
    const { id } = await post(`/api/projects/${projectId}/test-cases`, {
      title: name,
      module,
      type: 'API',
      steps: [{ action: 'REQUEST', method: 'GET', path }],
      assertions: [{ type: 'STATUS_IS', value: '200' }],
    });
    await post(`/api/test-cases/${id}/approve`, {}, 200);
    tests[name] = id;
  };

  /** Stores a run as the worker would. Null leaves a test for closeRun. */
  const addRun = async (
    environmentId: string,
    outcomes: Record<string, TestResultStatus | null>,
  ) => {
    const createdAt = nextTime();
    return ds.transaction(async (manager) => {
      const run = await manager.save(
        manager.create(TestRun, {
          projectId,
          connectionId,
          environmentId,
          baseUrl: 'http://shop.example.com',
          status: TestRunStatus.RUNNING,
          scopeJson: { modules: [], types: [], picked: false },
          configJson: {
            environmentName: environmentId === staging ? 'Staging' : 'Testing',
          } as TestRun['configJson'],
          totalTests: Object.keys(outcomes).length,
          startedAt: createdAt,
          createdAt,
        }),
      );
      let position = 0;
      for (const [name, status] of Object.entries(outcomes)) {
        const test = await manager.findOneByOrFail(TestCase, {
          id: tests[name],
        });
        await manager.insert(TestResult, {
          testRunId: run.id,
          testCaseId: test.id,
          position: position++,
          snapshotJson: {
            title: test.title,
            module: test.module,
            type: test.type,
            priority: test.priority,
            steps: test.stepsJson,
            assertions: test.assertionsJson,
          } as TestResult['snapshotJson'],
          status,
          durationMs: status && 120,
          errorSummary:
            status === FAILED ? '=HYPERLINK("http://evil.example")' : null,
        });
      }
      await closeRun(manager, run, { skipReason: 'The run ended' });
      return run.id;
    });
  };

  const addLoad = async (
    status: PerformanceRunStatus,
    p95Ms: number,
    passed: boolean,
  ) => {
    const stats = { requests: 10, errorPercent: 0, p95Ms } as LoadStats;
    const { id } = await ds.getRepository(PerformanceRun).save({
      projectId,
      connectionId,
      environmentId: staging,
      baseUrl: 'http://shop.example.com',
      type: 'LOAD' as PerformanceRun['type'],
      status,
      configJson: {
        environmentName: 'Staging',
        virtualUsers: 5,
        requests: [],
      } as unknown as PerformanceRun['configJson'],
      resultsJson: {
        totals: { ...stats, receivedBytes: 1 },
        steps: [{ ...stats, users: 5, fromSecond: 0, toSecond: 10, passed }],
        endpoints: [
          {
            ...stats,
            method: 'GET' as PerformanceResults['endpoints'][number]['method'],
            path: '/api/items/{id}',
            steps: [{ ...stats, passed }],
          },
        ],
        timeline: [],
        bestStep: passed ? { users: 5, requestsPerSecond: 1 } : null,
        degradedAtUsers: passed ? null : 5,
        firstDegraded: null,
        stoppedEarly: null,
        generator: { version: '2.4.0', cpus: 2, memoryMb: 512 },
      },
      completedAt: new Date(),
      createdAt: nextTime(),
    });
    return id;
  };

  beforeAll(async () => {
    if (!hasDb) return;
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HostResolver)
      .useValue({ resolve: () => Promise.resolve(['93.184.216.34']) })
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);

    const register = async (name: string) => {
      const res = await http()
        .post('/api/auth/register')
        .send({
          name,
          email: `${name}${suffix}@ex.com`,
          password: 'Gaslight-221b',
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    };
    owner = await register('report-owner');
    stranger = await register('report-stranger');
    projectId = (await post('/api/projects', { name: 'Shop' })).id;
    const connections = `/api/projects/${projectId}/connections`;
    connectionId = (
      await post(connections, {
        name: 'Shop',
        kind: 'API',
        allowedHosts: ['shop.example.com', 'test.example.com'],
        authorizationConfirmed: true,
      })
    ).id;
    const addEnvironment = async (type: string, host: string) =>
      (
        await post(`${connections}/${connectionId}/environments`, {
          name: type.toLowerCase(),
          type,
          baseUrl: `http://${host}`,
        })
      ).id;
    staging = await addEnvironment('STAGING', 'shop.example.com');
    testing = await addEnvironment('TESTING', 'test.example.com');
    await addTest('Read an item', 'Product Catalog', '/api/items/7');
    await addTest('Search', 'Product Catalog', '/api/search');
    await addTest('Open the cart', 'Shopping Cart', '/api/cart');
    await addTest('Never run', 'Shopping Cart', '/api/never');
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    await app?.close();
  });

  maybe('is empty but complete before the first run', async () => {
    const summary = await get<ReportSummary>(reports('summary'));
    expect(summary).toMatchObject({
      projectName: 'Shop',
      environments: [],
      environment: null,
      tests: { approved: 4, passed: 0, failed: 0, notRun: 4 },
      problems: [],
      endpoints: [],
      performance: null,
    });
    expect(await get(reports('history'))).toEqual({
      environment: null,
      testRuns: [],
      performanceRuns: [],
      frequentFailures: [],
    });
  });

  describe('with runs', () => {
    beforeAll(async () => {
      if (!hasDb) return;
      runs.first = await addRun(staging, {
        'Read an item': PASSED,
        Search: FAILED,
        'Open the cart': PASSED,
      });
      // The search is fixed, the cart breaks, and one test is skipped.
      runs.second = await addRun(staging, {
        'Read an item': null,
        Search: PASSED,
        'Open the cart': FAILED,
      });
      runs.blocked = await addRun(testing, { Search: BLOCKED });
      runs.slow = await addLoad(PerformanceRunStatus.FAILED, 1500, false);
      runs.fast = await addLoad(PerformanceRunStatus.PASSED, 200, true);
      runs.cancelled = await addLoad(PerformanceRunStatus.CANCELLED, 9, true);
    });

    maybe('shows the newest result of every test', async () => {
      const summary = await get<ReportSummary>(reports('summary'));
      expect(summary.environment?.id).toBe(staging);
      expect(summary.environments.map(({ id }) => id)).toEqual([
        staging,
        testing,
      ]);
      // A skipped test keeps the result that it had before.
      expect(summary.tests).toEqual({
        approved: 4,
        passed: 2,
        failed: 1,
        blocked: 0,
        inconclusive: 0,
        notRun: 1,
      });
      expect(summary.modules).toMatchObject([
        { module: 'Product Catalog', approved: 2, passed: 2 },
        { module: 'Shopping Cart', approved: 2, failed: 1, notRun: 1 },
      ]);
      expect(summary.problems).toMatchObject([
        {
          testCaseId: tests['Open the cart'],
          status: 'FAILED',
          testRunId: runs.second,
        },
      ]);
      // The cancelled run proves nothing, so the one before it counts.
      expect(summary.performance).toMatchObject({ id: runs.fast });
      expect(summary.endpoints).toMatchObject([
        {
          path: '/api/items/{id}',
          performance: { runId: runs.fast, p95Ms: 200, passed: true },
        },
      ]);
    });

    maybe('keeps environments apart', async () => {
      const { tests: counts } = await get<ReportSummary>(
        reports(`summary?environmentId=${testing}`),
      );
      expect(counts).toMatchObject({ passed: 0, blocked: 1, notRun: 3 });
    });

    maybe('lists the history, with counts that match the results', async () => {
      const history = await get<ReportHistory>(reports('history'));
      expect(history.testRuns.map(({ id }) => id)).toEqual([
        runs.second,
        runs.first,
      ]);
      for (const { id, summaryJson } of history.testRuns) {
        const results = await ds
          .getRepository(TestResult)
          .findBy({ testRunId: id });
        const count = (status: TestResultStatus) =>
          results.filter((result) => result.status === status).length;
        expect(summaryJson).toEqual({
          passed: count(PASSED),
          failed: count(FAILED),
          blocked: count(BLOCKED),
          skipped: count(TestResultStatus.SKIPPED),
          inconclusive: 0,
        });
      }
      expect(history.performanceRuns.map(({ id }) => id)).toEqual([
        runs.fast,
        runs.slow,
      ]);
      expect(history.frequentFailures).toEqual([
        {
          testCaseId: tests['Open the cart'],
          title: 'Open the cart',
          runs: 2,
          failed: 1,
        },
        { testCaseId: tests.Search, title: 'Search', runs: 2, failed: 1 },
      ]);
      const limited = await get<ReportHistory>(reports('history?limit=1'));
      expect(limited.testRuns).toHaveLength(1);
    });

    maybe('compares two runs', async () => {
      const { tests: compared } = await get<TestRunComparison>(
        reports(`test-run-comparison?from=${runs.first}&to=${runs.second}`),
      );
      expect(compared.map(({ title, change }) => [title, change])).toEqual([
        ['Open the cart', 'BROKEN'],
        ['Search', 'FIXED'],
        ['Read an item', 'UNCLEAR'],
      ]);
      const load = await get<PerformanceComparison>(
        reports(`performance-comparison?from=${runs.slow}&to=${runs.fast}`),
      );
      expect(load).toMatchObject({
        sameLoad: true,
        endpoints: [{ from: { p95Ms: 1500 }, to: { p95Ms: 200 } }],
      });
      await http()
        .get(
          reports(
            `performance-comparison?from=${runs.slow}&to=${runs.cancelled}`,
          ),
        )
        .set(auth())
        .expect(400);
    });

    maybe('exports CSV files that cannot run formulas', async () => {
      const download = async (path: string, name: string) => {
        const res = await http().get(path).set(auth()).expect(200);
        expect(res.headers['content-type']).toContain('text/csv');
        expect(res.headers['content-disposition']).toContain(`"${name}.csv"`);
        return res.text.trim().split('\r\n');
      };
      const current = await download(reports('tests.csv'), 'tests');
      expect(current).toHaveLength(5);
      expect(current.filter((line) => line.includes('NOT_RUN'))).toHaveLength(
        1,
      );
      const run = await download(
        `/api/test-runs/${runs.second}/results.csv`,
        'test-run',
      );
      expect(run).toHaveLength(4);
      expect(run[3]).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
      const load = await download(
        `/api/performance-runs/${runs.fast}/results.csv`,
        'performance-run',
      );
      expect(load.map((line) => line.split(',')[0]).slice(1)).toEqual([
        'Total',
        'Step',
        'Endpoint',
      ]);
    });

    maybe('gives the dashboard only the own projects', async () => {
      const own = await get<ReportOverview>('/api/reports/overview');
      expect(own.projects).toMatchObject([{ id: projectId }]);
      expect(own.projects[0].tests.approved).toBe(4);
      expect(own.recentRuns).toHaveLength(6);
      expect(own.recentRuns[0]).toMatchObject({
        kind: 'PERFORMANCE',
        id: runs.cancelled,
        projectName: 'Shop',
        environmentName: 'Staging',
      });
      const res = await http()
        .get('/api/reports/overview')
        .set(auth(stranger))
        .expect(200);
      expect(res.body).toEqual({ projects: [], recentRuns: [] });
    });

    maybe('is closed to strangers and to guests', async () => {
      const paths = [
        reports('summary'),
        reports('history'),
        reports(`test-run-comparison?from=${runs.first}&to=${runs.second}`),
        reports(`performance-comparison?from=${runs.slow}&to=${runs.fast}`),
        reports('tests.csv'),
        `/api/test-runs/${runs.first}/results.csv`,
        `/api/performance-runs/${runs.fast}/results.csv`,
      ];
      for (const path of paths) {
        await http().get(path).set(auth(stranger)).expect(404);
        await http().get(path).expect(401);
      }
      await http().get('/api/reports/overview').expect(401);
    });

    maybe('does not mix projects in a comparison', async () => {
      const other = (await post('/api/projects', { name: 'Other' })).id;
      await http()
        .get(
          `/api/projects/${other}/reports/test-run-comparison?from=${runs.first}&to=${runs.second}`,
        )
        .set(auth())
        .expect(404);
    });

    maybe('rejects unknown environments and bad input', async () => {
      const expectStatus = (path: string, status: number) =>
        http().get(reports(path)).set(auth()).expect(status);
      await expectStatus(`summary?environmentId=${projectId}`, 404);
      await expectStatus('summary?environmentId=x', 400);
      await expectStatus('history?limit=51', 400);
      await expectStatus('test-run-comparison', 400);
    });

    maybe('forgets a result when the test is edited', async () => {
      const id = tests['Open the cart'];
      const { module, type, stepsJson, assertionsJson } = await ds
        .getRepository(TestCase)
        .findOneByOrFail({ id });
      await http()
        .patch(`/api/test-cases/${id}`)
        .set(auth())
        .send({
          title: 'Open the new cart',
          module,
          type,
          steps: stepsJson,
          assertions: assertionsJson,
        })
        .expect(200);
      await post(`/api/test-cases/${id}/approve`, {}, 200);
      // The runs above have times in the future, so move the approval too.
      await ds.getRepository(TestCase).update(id, { reviewedAt: nextTime() });
      const summary = await get<ReportSummary>(reports('summary'));
      expect(summary.tests).toMatchObject({ failed: 0, notRun: 2 });
      expect(summary.problems).toEqual([]);
      // The runs themselves stay as they were.
      const history = await get<ReportHistory>(reports('history'));
      expect(history.testRuns[0].summaryJson).toMatchObject({ failed: 1 });
    });
  });
});
