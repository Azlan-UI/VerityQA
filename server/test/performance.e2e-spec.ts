import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { TargetConnector } from '../src/common/target-safety/guarded-proxy';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import type { EnvironmentView } from '../src/connections/connection.views';
import { ApiEndpoint } from '../src/database/entities/api-endpoint.entity';
import {
  ApiEndpointSource,
  HttpMethod,
} from '../src/database/entities/api-endpoint.enums';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { PerformanceRun } from '../src/database/entities/performance-run.entity';
import type { Paginated } from '../src/discovery/discovery.service';
import { ANALYSIS_QUEUE, PERFORMANCE_QUEUE } from '../src/jobs/queues';
import { WorkerModule } from '../src/jobs/worker.module';
import type {
  PerformanceResultsView,
  PerformanceRunView,
} from '../src/performance/performance.service';
import { configureApp } from '../src/setup-app';
import { ACCOUNT, TOKEN } from './utils/demo-shop';
import { type FakeOllama, startFakeOllama } from './utils/fake-ollama';
import { type LoadTarget, startLoadTarget } from './utils/load-target';
import { resetTestDatabase } from './utils/reset-test-db';

jest.setTimeout(120_000);

const BASE_URL = 'http://shop.example.com';
const randomId = '3f0c2a52-6c7e-4f0f-9d54-0d7f5c9f1a11';

describe('Performance runs (e2e)', () => {
  let app: INestApplication<App>;
  let worker: TestingModule;
  let ds: DataSource;
  let target: LoadTarget;
  let ollama: FakeOllama;
  let folder = '';
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const hasK6 =
    spawnSync(process.env.K6_PATH || 'k6', ['version']).status === 0;
  const maybe = hasDb ? it : it.skip;
  // CI must have k6, so there a missing one fails the tests.
  const withK6 = hasDb && (hasK6 || process.env.CI) ? it : it.skip;
  const changed = {
    ARTIFACTS_DIR: process.env.ARTIFACTS_DIR,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    OLLAMA_MODEL: process.env.OLLAMA_MODEL,
    CREDENTIALS_ENCRYPTION_KEY: process.env.CREDENTIALS_ENCRYPTION_KEY,
  };
  const suffix = Date.now();
  let owner = '';
  let stranger = '';
  let project = '';
  let connectionId = '';
  let environment: EnvironmentView;
  let environments = '';
  const endpoints: Record<string, string> = {};

  // Public names and addresses, so the real safety checks still apply. Only
  // the last step, opening the connection, leads to the local API.
  const addresses = new Map<string, string>();
  const resolver = {
    resolve: (host: string) =>
      Promise.resolve([addresses.get(host) ?? '93.184.216.34']),
  };
  const connector = { connect: () => net.connect(target.port, '127.0.0.1') };

  const http = () => request(app.getHttpServer());
  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });
  const post = async <T = { id: string }>(
    path: string,
    body: object = {},
    expected = 201,
  ) => {
    const res = await http().post(path).set(auth()).send(body).expect(expected);
    return res.body as T;
  };
  const get = async <T>(path: string) => {
    const res = await http().get(path).set(auth()).expect(200);
    return res.body as T;
  };
  const addEnvironment = (extra: object) =>
    post<EnvironmentView>(environments, {
      name: 'Extra',
      type: 'STAGING',
      ...extra,
    });
  const verify = ({ id }: { id: string }) =>
    post<{ environment: EnvironmentView; problem: string | null }>(
      `${environments}/${id}/verification`,
      {},
      200,
    );
  const call = (path: string, url = path) => ({
    endpointId: endpoints[path],
    url,
  });
  const signIn = () => ({
    ...call('/api/login'),
    body: '{"email":"{{account.username}}","password":"{{account.password}}"}',
  });
  const start = (body: object = {}, token = owner) =>
    http()
      .post(`${project}/performance-runs`)
      .set(auth(token))
      .send({
        connectionId,
        environmentId: environment.id,
        type: 'LOAD',
        virtualUsers: 2,
        durationSeconds: 10,
        thinkTimeMs: 100,
        requests: [call('/api/search')],
        ...body,
      });
  const started = async (body: object = {}) => {
    const res = await start(body).expect(202);
    return (res.body as PerformanceRunView).id;
  };
  const until = async (
    id: string,
    ready: (run: PerformanceRunView) => boolean,
  ) => {
    for (const deadline = Date.now() + 90_000; Date.now() < deadline;) {
      const run = await get<PerformanceRunView>(`/api/performance-runs/${id}`);
      if (ready(run)) return run;
      await sleep(200);
    }
    throw new Error(`Run ${id} did not get there in time`);
  };
  const finish = async (body: object = {}) => {
    const id = await started(body);
    const run = await until(id, ({ completedAt }) => !!completedAt);
    const { resultsJson, evidence } = await get<PerformanceResultsView>(
      `/api/performance-runs/${id}/results`,
    );
    return { run, results: resultsJson, evidence };
  };
  const audits = (entityId: string) =>
    ds.getRepository(AuditLog).find({
      where: { entityId },
      order: { createdAt: 'ASC' },
    });

  beforeAll(async () => {
    if (!hasDb) return;
    folder = await mkdtemp(join(tmpdir(), 'verityqa-e2e-'));
    target = await startLoadTarget();
    ollama = await startFakeOllama('test-model:1b');
    Object.assign(process.env, {
      ARTIFACTS_DIR: folder,
      OLLAMA_BASE_URL: ollama.url,
      OLLAMA_MODEL: 'test-model:1b',
      CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HostResolver)
      .useValue(resolver)
      .overrideProvider(TargetConnector)
      .useValue(connector)
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
    for (const queue of [PERFORMANCE_QUEUE, ANALYSIS_QUEUE]) {
      await app.get<Queue>(getQueueToken(queue)).obliterate({ force: true });
    }
    worker = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HostResolver)
      .useValue(resolver)
      .overrideProvider(TargetConnector)
      .useValue(connector)
      .compile();
    await worker.init();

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
    owner = await register('load-owner');
    stranger = await register('load-stranger');
    const { id: projectId } = await post('/api/projects', { name: 'Shop' });
    project = `/api/projects/${projectId}`;
    connectionId = (
      await post(`${project}/connections`, {
        name: 'Shop API',
        kind: 'API',
        allowedHosts: ['shop.example.com', 'inside.example.com'],
        authorizationConfirmed: true,
      })
    ).id;
    environments = `${project}/connections/${connectionId}/environments`;
    environment = await addEnvironment({ name: 'Staging', baseUrl: BASE_URL });
    await http()
      .put(`${environments}/${environment.id}/credentials`)
      .set(auth())
      .send(ACCOUNT)
      .expect(200);
    const repo = ds.getRepository(ApiEndpoint);
    for (const path of [
      '/api/login',
      '/api/items/{id}',
      '/api/search',
      '/api/away',
      '/api/broken',
    ]) {
      const { id } = await repo.save(
        repo.create({
          projectId,
          connectionId,
          path,
          method: path === '/api/login' ? HttpMethod.POST : HttpMethod.GET,
          source: ApiEndpointSource.OPENAPI,
        }),
      );
      endpoints[path] = id;
    }
  });

  afterAll(async () => {
    await worker?.close();
    await resetTestDatabase(ds);
    await app?.close();
    await target?.close();
    await ollama?.close();
    if (folder) await rm(folder, { recursive: true, force: true });
    for (const [name, value] of Object.entries(changed)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  describe('ownership', () => {
    maybe('is proven only by the exact token on the target', async () => {
      expect(environment.verificationStatus).toBe('UNVERIFIED');
      expect(environment.verificationToken).toMatch(/^[0-9a-f]{32}$/);
      await start().expect(409);

      target.ownershipFile = null;
      expect(await verify(environment)).toMatchObject({
        problem: `${BASE_URL}/.well-known/verityqa.txt answered 404, not 200`,
        environment: { verificationStatus: 'FAILED', verifiedAt: null },
      });
      target.ownershipFile = `x${environment.verificationToken}`;
      expect((await verify(environment)).problem).toMatch('exactly the token');
      const before = await audits(environment.id);

      target.ownershipFile = `${environment.verificationToken}\n`;
      const { environment: verified, problem } = await verify(environment);
      expect(problem).toBeNull();
      expect(verified.verificationStatus).toBe('VERIFIED');
      expect(verified.verifiedAt).not.toBeNull();

      const added = (await audits(environment.id)).slice(before.length);
      expect(added).toMatchObject([
        { safeMetadata: { ownership: 'verified' } },
      ]);
      expect(JSON.stringify(added)).not.toContain(
        environment.verificationToken,
      );
    });

    maybe('cannot be checked by others', async () => {
      await http()
        .post(`${environments}/${environment.id}/verification`)
        .set(auth(stranger))
        .expect(404);
    });
  });

  describe('a run that is not allowed', () => {
    maybe.each([
      ['too many users', { virtualUsers: 51 }],
      ['too many requests per second', { requestsPerSecond: 51 }],
      ['too much time', { durationSeconds: 290, rampUpSeconds: 11 }],
      ['too much time in a soak test', { type: 'SOAK', durationSeconds: 901 }],
      ['no requests', { requests: [] }],
      ['a script', { script: 'http.get("http://evil.example.com")' }],
      [
        'a script in a request',
        { requests: [{ endpointId: randomId, url: '/', script: 'x' }] },
      ],
      [
        'an unknown endpoint',
        { requests: [{ endpointId: randomId, url: '/' }] },
      ],
      ['a user limit in a stress test', { type: 'STRESS', requestsPerUser: 5 }],
      ['a pass mark of nothing', { thresholds: { p95Ms: 0 } }],
    ])('is refused for %s', async (_name, body) => {
      await start(body).expect(400);
    });

    maybe('is refused for another address', async () => {
      const url = 'http://evil.example.com/api/search';
      await start({ requests: [call('/api/search', url)] }).expect(400);
    });

    maybe('is refused for production without a confirmation', async () => {
      const production = await addEnvironment({
        name: 'Live',
        type: 'PRODUCTION',
        baseUrl: `${BASE_URL}/live`,
      });
      target.ownershipFile = production.verificationToken;
      expect((await verify(production)).problem).toBeNull();
      const environmentId = production.id;
      // Disabled until somebody enables it.
      await start({ environmentId, confirmProduction: true }).expect(409);
      await http()
        .patch(`${environments}/${production.id}`)
        .set(auth())
        .send({ status: 'ENABLED', confirmProduction: true })
        .expect(200);
      await start({ environmentId }).expect(400);
      target.ownershipFile = environment.verificationToken;
    });

    maybe('is refused for a private address', async () => {
      const inside = await addEnvironment({
        name: 'Inside',
        baseUrl: 'http://inside.example.com',
      });
      addresses.set('inside.example.com', '10.0.0.5');
      expect((await verify(inside)).problem).toMatch('private');
      const res = await start({ environmentId: inside.id }).expect(400);
      expect((res.body as { message: string }).message).toMatch('private');
    });

    maybe('is never stored or queued, and is hidden from others', async () => {
      await start({}, stranger).expect(404);
      const { total } = await get<Paginated<PerformanceRunView>>(
        `${project}/performance-runs`,
      );
      expect(total).toBe(0);
      const queue = app.get<Queue>(getQueueToken(PERFORMANCE_QUEUE));
      expect(await queue.count()).toBe(0);
    });
  });

  describe('a run', () => {
    withK6('finds the load that the application can take', async () => {
      // 6 users can never have more than 6 requests active; 12 users do.
      target.capacity = 6;
      target.searchMs = 300;
      const { run, results, evidence } = await finish({
        type: 'STRESS',
        virtualUsers: 12,
        durationSeconds: 20,
        thinkTimeMs: 20,
        signIn: signIn(),
        requests: [
          call('/api/items/{id}', '/api/items/7'),
          call('/api/search', '/api/search?q=lamp'),
        ],
      });
      target.capacity = Infinity;
      target.searchMs = 20;

      expect(run).toMatchObject({ status: 'FAILED', errorSummary: null });
      expect(results).toMatchObject({
        stoppedEarly: null,
        totals: { failed: 0, timeouts: 0 },
        steps: [
          { users: 6, fromSecond: 0, toSecond: 10, passed: true },
          { users: 12, fromSecond: 10, toSecond: 20, passed: false },
        ],
        bestStep: { users: 6 },
        degradedAtUsers: 12,
        firstDegraded: { method: 'GET', path: '/api/search' },
        generator: { version: expect.stringMatching(/^\d+\.\d+/) as string },
      });
      expect(results?.totals.requests).toBeGreaterThan(50);
      expect(results?.totals.receivedBytes).toBeGreaterThan(1000);
      expect(results?.timeline).toHaveLength(20);
      expect(Math.max(...results!.timeline.map(({ users }) => users))).toBe(12);

      const [{ id, kind }] = evidence;
      expect(kind).toBe('METRICS');
      const file = await http()
        .get(`/api/evidence/${id}`)
        .set(auth())
        .buffer(true)
        .parse((stream, done) => {
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const raw = gunzipSync(file.body as Buffer).toString('utf8');
      expect(raw).toContain('"http_req_duration"');
      for (const secret of [
        TOKEN,
        ACCOUNT.password,
        ACCOUNT.username,
        'lamp',
      ]) {
        expect(raw).not.toContain(secret);
      }
      await http().get(`/api/evidence/${id}`).set(auth(stranger)).expect(404);
      expect(JSON.stringify(run)).not.toContain(ACCOUNT.password);
      expect(await audits(run.id)).toMatchObject([
        {
          action: 'CREATE',
          safeMetadata: { type: 'STRESS', virtualUsers: 12 },
        },
      ]);

      ollama.answer = () =>
        JSON.stringify({
          observed: 'The search became slow.',
          possibleCauses: ['Too few workers'],
          severity: 'HIGH',
          nextSteps: ['Look at the search'],
        });
      const path = `/api/performance-runs/${run.id}`;
      await post(`${path}/analysis`, {}, 202);
      let analysis = null;
      for (let i = 0; i < 100 && analysis?.status !== 'COMPLETED'; i += 1) {
        await sleep(100);
        ({ aiAnalysisJson: analysis } = await get<PerformanceResultsView>(
          `${path}/results`,
        ));
      }
      expect(analysis).toMatchObject({ observed: 'The search became slow.' });
      expect(ollama.calls.at(-1)?.messages[1].content).toContain(
        'GET /api/search',
      );
      // An opinion never changes the result.
      expect((await get<PerformanceRunView>(path)).status).toBe('FAILED');
    });

    withK6('never sends more than the chosen rate', async () => {
      target.hits.length = 0;
      const { run, results } = await finish({
        virtualUsers: 5,
        requestsPerSecond: 10,
        thinkTimeMs: 0,
      });
      expect(run).toMatchObject({
        status: 'PASSED',
        bestStep: { users: 5 },
      });
      expect(results?.totals.requests).toBeGreaterThan(80);
      const hits = target.hits.filter(({ path }) => path === '/api/search');
      expect(hits.length).toBeLessThanOrEqual(125);
    });

    withK6('ends when every user has sent their requests', async () => {
      const { run, results } = await finish({
        durationSeconds: 60,
        requestsPerUser: 5,
      });
      expect(run.status).toBe('PASSED');
      expect(results?.totals.requests).toBe(10);
      expect(results?.stoppedEarly).toBeNull();
    });

    withK6('does not follow redirects', async () => {
      const { results } = await finish({ requests: [call('/api/away')] });
      expect(results?.totals.failed).toBe(0);
      expect(results?.totals.requests).toBeGreaterThan(20);
    });

    withK6('stops when the application collapses', async () => {
      const { run, results } = await finish({
        durationSeconds: 60,
        requests: [call('/api/broken')],
      });
      expect(run.status).toBe('FAILED');
      expect(results?.stoppedEarly).toMatch('More than half');
      expect(results?.steps).toMatchObject([
        { errorPercent: 100, passed: false },
      ]);
    });

    withK6('can be cancelled, and then sends nothing more', async () => {
      const id = await started({ durationSeconds: 60 });
      await start().expect(409); // One active run per environment.
      await until(id, ({ startedAt }) => !!startedAt);
      await sleep(5000);
      const path = `/api/performance-runs/${id}`;
      const cancelled = await post<PerformanceRunView>(
        `${path}/cancel`,
        {},
        200,
      );
      expect(cancelled.status).toBe('CANCELLED');
      await post(`${path}/cancel`, {}, 409);
      await sleep(3000);
      const { length } = target.hits;
      await sleep(1500);
      expect(target.hits).toHaveLength(length);
      expect(await audits(id)).toMatchObject([
        { action: 'CREATE' },
        {
          action: 'UPDATE',
          safeMetadata: { status: 'CANCELLED', previousStatus: 'RUNNING' },
        },
      ]);
      const run = await ds
        .getRepository(PerformanceRun)
        .findOneByOrFail({ id });
      expect(run.status).toBe('CANCELLED');
    });

    withK6('explains a sign-in that does not work', async () => {
      const { run, results } = await finish({
        signIn: {
          ...call('/api/login'),
          body: '{"email":"{{account.password}}","password":"{{account.password}}"}',
        },
      });
      expect(run).toMatchObject({
        status: 'ERROR',
        errorSummary: 'The sign-in request answered 401',
      });
      expect(results).toBeNull();
    });

    maybe('needs the token on the target every time', async () => {
      target.ownershipFile = null;
      target.hits.length = 0;
      const { run } = await finish();
      target.ownershipFile = environment.verificationToken;
      expect(run).toMatchObject({
        status: 'ERROR',
        errorSummary: expect.stringContaining('ownership check') as string,
      });
      expect(target.hits.map(({ path }) => path)).toEqual([
        '/.well-known/verityqa.txt',
      ]);
    });
  });
});
