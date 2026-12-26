import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import type {
  PlanningRunView,
  TemplateResult,
} from '../src/ai-planning/ai-planning.service';
import { AppModule } from '../src/app.module';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import type { Paginated } from '../src/discovery/discovery.service';
import { PLANNING_QUEUE } from '../src/jobs/queues';
import { WorkerModule } from '../src/jobs/worker.module';
import { configureApp } from '../src/setup-app';
import type {
  TestCaseDetails,
  TestCaseView,
} from '../src/test-cases/test-cases.service';
import { type FakeOllama, startFakeOllama } from './utils/fake-ollama';
import { resetTestDatabase } from './utils/reset-test-db';

jest.setTimeout(60_000);

const MODEL = 'test-model:1b';
const OPENAPI = {
  openapi: '3.0.3',
  info: { title: 'Shop', version: '1' },
  paths: {
    '/api/cart': {
      get: {
        summary: 'Show the cart',
        responses: { 200: { description: 'OK' } },
      },
      post: {
        summary: 'Add to the cart',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['productId'],
                properties: { productId: { type: 'integer' } },
              },
            },
          },
        },
        responses: { 201: { description: 'Added' } },
      },
    },
    '/api/cart/{id}': { get: { responses: { 404: { description: 'None' } } } },
  },
};

describe('Test cases and planning (e2e)', () => {
  let app: INestApplication<App>;
  let worker: TestingModule;
  let ds: DataSource;
  let ollama: FakeOllama;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const original = {
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    OLLAMA_MODEL: process.env.OLLAMA_MODEL,
  };
  const suffix = Date.now();
  let owner = '';
  let stranger = '';
  let project = '';
  let requirementId = '';

  const http = () => request(app.getHttpServer());
  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });
  const post = async <T = { id: string }>(
    path: string,
    body: object = {},
    status = 201,
  ) => {
    const res = await http().post(path).set(auth()).send(body).expect(status);
    return res.body as T;
  };
  const get = async <T>(path: string) => {
    const res = await http().get(path).set(auth()).expect(200);
    return res.body as T;
  };
  const message = (body: unknown) =>
    String((body as { message: string | string[] }).message);

  const manual = {
    module: 'Shopping Cart',
    title: 'Adds a product',
    type: 'API',
    steps: [
      {
        action: 'REQUEST',
        method: 'POST',
        path: '/api/cart',
        body: '{"productId":1}',
      },
    ],
    assertions: [{ type: 'STATUS_IS', value: '201' }],
  };
  const create = (body: object = {}, status = 201) =>
    post<TestCaseDetails>(
      `${project}/test-cases`,
      { ...manual, ...body },
      status,
    );
  const approveScope = async (overrides: object = {}) => {
    const { id } = await post(`${project}/requirements`, {
      description: 'Check the cart. Use token: hunter2',
      modules: ['Shopping Cart'],
      testTypes: ['API', 'NEGATIVE', 'EDGE_CASE'],
      ...overrides,
    });
    await post(`${project}/requirements/${id}/approve`, {}, 200);
    return id;
  };
  const start = (id: string, status = 202) =>
    post<PlanningRunView>(
      `${project}/requirements/${id}/planning-runs`,
      {},
      status,
    );
  const until = async (
    id: string,
    done: (run: PlanningRunView) => boolean,
  ): Promise<PlanningRunView> => {
    for (const end = Date.now() + 30_000; Date.now() < end; await sleep(100)) {
      const run = await get<PlanningRunView>(`${project}/planning-runs/${id}`);
      if (done(run)) return run;
    }
    throw new Error(`Run ${id} did not reach the expected state`);
  };
  const ended = (id: string) => until(id, (run) => run.completedAt !== null);
  const draft = (overrides: object = {}) => ({
    evidence: 'E1',
    title: 'Shows the cart',
    type: 'API',
    priority: 'HIGH',
    description: 'Reads the cart.',
    preconditions: [],
    steps: [{ action: 'REQUEST', method: 'GET', path: '/api/cart' }],
    assertions: [{ type: 'STATUS_IS', value: '200' }],
    expectedResult: 'The cart is returned.',
    assumptions: [],
    ...overrides,
  });
  const answer = (...testCases: object[]) =>
    JSON.stringify({ testCases, questions: ['Is there a limit?'] });

  beforeAll(async () => {
    if (!hasDb) return;
    ollama = await startFakeOllama(MODEL);
    process.env.OLLAMA_BASE_URL = ollama.url;
    process.env.OLLAMA_MODEL = MODEL;
    const resolver = { resolve: () => Promise.resolve(['93.184.216.34']) };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HostResolver)
      .useValue(resolver)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
    await app
      .get<Queue>(getQueueToken(PLANNING_QUEUE))
      .obliterate({ force: true });
    worker = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();
    await worker.init();

    const register = async (name: string) => {
      const res = await http()
        .post('/api/auth/register')
        .send({
          name,
          email: `${name}-${suffix}@example.com`,
          password: 'Gaslight-221b',
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    };
    owner = await register('case-owner');
    stranger = await register('case-stranger');
    const { id } = await post('/api/projects', { name: 'Shop' });
    project = `/api/projects/${id}`;
    const connection = await post(`${project}/connections`, {
      name: 'Shop',
      kind: 'API',
      allowedHosts: ['shop.example.com'],
      authorizationConfirmed: true,
    });
    await http()
      .post(`${project}/api-imports`)
      .set(auth())
      .field('connectionId', connection.id)
      .attach('file', Buffer.from(JSON.stringify(OPENAPI)), 'api.json')
      .expect(201);
    requirementId = await approveScope();
  });

  afterAll(async () => {
    await worker?.close();
    await resetTestDatabase(ds);
    await app?.close();
    await ollama?.close();
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  describe('test cases', () => {
    maybe('go from draft to approved, and back when edited', async () => {
      const created = await create({ requirementId, title: 'Review me' });
      expect(created).toMatchObject({
        status: 'DRAFT',
        generatedBy: 'DEVELOPER',
        missing: [],
      });
      const url = `/api/test-cases/${created.id}`;
      const approved = await post<TestCaseDetails>(`${url}/approve`, {}, 200);
      expect(approved.status).toBe('APPROVED');
      expect(approved.reviewedAt).not.toBeNull();

      const edited = await http()
        .patch(url)
        .set(auth())
        .send({ title: 'Reviewed again' })
        .expect(200);
      expect(edited.body).toMatchObject({
        title: 'Reviewed again',
        status: 'DRAFT',
        reviewedAt: null,
        stepsJson: created.stepsJson,
      });

      expect(
        await post(`${url}/reject`, { reason: 'Not useful' }, 200),
      ).toMatchObject({ status: 'REJECTED', rejectionReason: 'Not useful' });

      const logs = await ds.manager.find(AuditLog, {
        where: { entityId: created.id },
        order: { createdAt: 'ASC' },
      });
      expect(logs.map(({ action }) => action)).toEqual([
        'CREATE',
        'UPDATE',
        'UPDATE',
        'UPDATE',
      ]);
      expect(JSON.stringify(logs)).not.toContain('productId');
    });

    maybe('cannot be approved while unfinished', async () => {
      const { id, missing } = await create({
        title: 'Only an idea',
        steps: [],
        assertions: [],
      });
      expect(missing).toEqual([
        'Add at least one step',
        'Add at least one check',
      ]);
      const body = await post(`/api/test-cases/${id}/approve`, {}, 409);
      expect(message(body)).toContain('Add at least one step');
    });

    maybe('refuse unsafe or impossible plans', async () => {
      const refuse = async (body: object, text: string, status = 400) =>
        expect(message(await create(body, status))).toContain(text);
      const step = manual.steps[0];
      await refuse({ steps: [{ ...step, path: '//evil.test' }] }, 'single /');
      await refuse({ steps: [{ ...step, script: 'x' }] }, 'script');
      await refuse({ steps: [{ action: 'EVAL' }] }, 'action');
      await refuse({ type: 'LOAD' }, 'type must be one of');
      await refuse(
        { targetEndpointId: '00000000-0000-4000-8000-000000000000' },
        'not part of this project',
      );
      await refuse(
        { requirementId, module: 'Checkout' },
        'not in the requirement',
        409,
      );
    });

    maybe('are archived rather than deleted', async () => {
      const { id } = await create({ title: 'Old test' });
      const url = `/api/test-cases/${id}`;
      await http().delete(url).set(auth()).expect(200);
      expect((await get<TestCaseView>(url)).status).toBe('ARCHIVED');
      await post(`${url}/approve`, {}, 409);
      const find = (query: string) =>
        get<Paginated<TestCaseView>>(`${project}/test-cases?${query}`);
      expect((await find('search=old%20test')).total).toBe(0);
      expect((await find('search=old%20test&status=ARCHIVED')).total).toBe(1);
      expect((await find('type=API&generatedBy=AI')).total).toBe(0);
    });

    maybe("hide other people's test cases", async () => {
      const { id } = await create({ title: 'Private test' });
      const url = `/api/test-cases/${id}`;
      const as = auth(stranger);
      await http().get(url).expect(401);
      await http().get(`${project}/test-cases`).set(as).expect(404);
      const responses = await Promise.all([
        http().get(url).set(as),
        http().patch(url).set(as).send({ title: 'Mine now' }),
        http().post(`${url}/approve`).set(as),
        http().delete(url).set(as),
      ]);
      for (const { status, body } of responses) {
        expect(status).toBe(404);
        expect(message(body)).toBe('Test case not found');
      }
    });
  });

  describe('templates', () => {
    maybe('make the same tests only once', async () => {
      const path = `${project}/requirements/${requirementId}/template-test-cases`;
      const first = await post<TemplateResult>(path);
      const titles = first.created.map(({ title }) => title);
      expect(titles).toEqual(
        expect.arrayContaining([
          'GET /api/cart answers',
          'POST /api/cart refuses an empty body',
          'GET /api/cart/{id} reports an unknown ID',
        ]),
      );
      expect(
        await get<TestCaseDetails>(`/api/test-cases/${first.created[0].id}`),
      ).toMatchObject({
        status: 'DRAFT',
        generatedBy: 'TEMPLATE',
        requirementId,
      });
      expect(await post<TemplateResult>(path)).toEqual({
        created: [],
        duplicates: first.created.length,
      });
    });

    maybe('need an approved scope with evidence', async () => {
      const { id } = await post(`${project}/requirements`, {
        description: 'Check the cart.',
        modules: ['Shopping Cart'],
        testTypes: ['API'],
      });
      const path = `${project}/requirements/${id}/template-test-cases`;
      expect(message(await post(path, {}, 409))).toContain('Approve');

      const empty = await approveScope({
        description: 'Check the checkout.',
        modules: ['Checkout'],
      });
      const body = await post(
        `${project}/requirements/${empty}/template-test-cases`,
        {},
        409,
      );
      expect(message(body)).toContain('Nothing was discovered');
    });
  });

  describe('AI planning', () => {
    beforeEach(() => {
      ollama.calls = [];
      ollama.models = [MODEL];
      ollama.aborted = 0;
    });

    maybe('keeps good drafts and explains the rest', async () => {
      const product = { action: 'REQUEST', method: 'POST', path: '/api/cart' };
      ollama.answer = () =>
        answer(
          draft({
            title: 'Adds a product with an unknown ID',
            type: 'EDGE_CASE',
            steps: [{ ...product, body: '{"productId":999}' }],
            assertions: [{ type: 'STATUS_IS', value: '404' }],
          }),
          draft({
            title: 'Deletes everything',
            steps: [{ action: 'REQUEST', method: 'DELETE', path: '/api/all' }],
          }),
          draft({ evidence: 'E99', title: 'Made up' }),
        );
      const queued = await start(requirementId);
      expect(queued).toMatchObject({ status: 'QUEUED', startedAt: null });
      const run = await ended(queued.id);
      expect(run).toMatchObject({
        status: 'COMPLETED',
        configJson: { model: MODEL, maxCases: 10 },
        summaryJson: { created: 1, questions: ['Is there a limit?'] },
      });
      expect(run.summaryJson?.rejected.map(({ title }) => title)).toEqual([
        'Deletes everything',
        'Made up',
      ]);

      const { items } = await get<Paginated<TestCaseView>>(
        `${project}/test-cases?generatedBy=AI`,
      );
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        status: 'DRAFT',
        planningRunId: run.id,
        requirementId,
      });

      const [{ messages, options }] = ollama.calls;
      const sent = JSON.stringify(messages);
      expect(options.num_ctx).toBe(8192);
      expect(sent).toContain('/api/cart');
      expect(sent).not.toContain('hunter2');
    });

    maybe('asks once more after a useless answer', async () => {
      ollama.answer = () =>
        ollama.calls.length === 1
          ? 'not json'
          : answer(draft({ title: 'Second try', type: 'EDGE_CASE' }));
      const { id } = await start(requirementId);
      const run = await ended(id);
      expect(run.status).toBe('COMPLETED');
      expect(ollama.calls).toHaveLength(2);
      expect(ollama.calls[1].messages[1].content).toContain('WAS REFUSED');
    });

    maybe('stops the model when cancelled', async () => {
      ollama.answer = () => null;
      const { id } = await start(requirementId);
      await until(id, () => ollama.calls.length === 1);
      await start(requirementId, 409);
      const url = `${project}/planning-runs/${id}`;
      const cancelled = await post<PlanningRunView>(`${url}/cancel`, {}, 200);
      expect(cancelled.status).toBe('CANCELLED');
      for (let i = 0; i < 50 && ollama.aborted === 0; i += 1) await sleep(100);
      expect(ollama.aborted).toBe(1);
      expect((await get<PlanningRunView>(url)).status).toBe('CANCELLED');
      await post(`${url}/cancel`, {}, 409);
    });

    maybe('says so when the model is missing', async () => {
      ollama.models = [];
      expect(await get('/api/ai/status')).toMatchObject({
        ready: false,
        model: MODEL,
      });
      const body = await start(requirementId, 503);
      expect(message(body)).toContain('ollama pull');
    });

    maybe("hides other people's runs", async () => {
      const as = auth(stranger);
      await http().get(`${project}/planning-runs`).set(as).expect(404);
      await http()
        .post(`${project}/requirements/${requirementId}/planning-runs`)
        .set(as)
        .expect(404);
    });
  });
});
