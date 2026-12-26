import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import { ApiEndpoint } from '../src/database/entities/api-endpoint.entity';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { DISCOVERY_LIMITS } from '../src/discovery/crawl/crawl-limits';
import { TargetConnector } from '../src/common/target-safety/guarded-proxy';
import {
  type CrawledPage,
  SiteCrawler,
} from '../src/discovery/crawl/site-crawler';
import type {
  DiscoveredPageSummary,
  DiscoveredPageView,
  DiscoveryRunView,
  Paginated,
} from '../src/discovery/discovery.service';
import { DISCOVERY_QUEUE } from '../src/jobs/queues';
import { WorkerModule } from '../src/jobs/worker.module';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';
import { startTestSite, type TestSite } from './utils/test-site';

jest.setTimeout(120_000);

const BASE_URL = 'http://shop.example.com';
const SECRET = 'abc123';

describe('Discovery (e2e)', () => {
  let app: INestApplication<App>;
  let worker: TestingModule;
  let crawler: SiteCrawler;
  let ds: DataSource;
  let site: TestSite;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const suffix = Date.now();
  let owner = '';
  let stranger = '';
  let project = '';
  let connectionId = '';
  let environmentId = '';

  // Public names and addresses, so the real safety checks still apply. Only
  // the last step, opening the connection, leads to the local test site.
  const resolver = {
    resolve: (host: string) =>
      Promise.resolve(
        host === 'rebound.example.com' ? ['127.0.0.1'] : ['93.184.216.34'],
      ),
  };
  const dialled: string[] = [];
  const connector = {
    connect: (addresses: string[]) => {
      dialled.push(...addresses);
      return net.connect(site.port, '127.0.0.1');
    },
  };

  const http = () => request(app.getHttpServer());
  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });
  const start = (body: object = {}, token = owner) =>
    http()
      .post(`${project}/discovery-runs`)
      .set(auth(token))
      .send({ connectionId, environmentId, ...body });
  const get = async <T>(path: string) => {
    const res = await http()
      .get(project + path)
      .set(auth())
      .expect(200);
    return res.body as T;
  };
  const getRun = (id: string) => get<DiscoveryRunView>(`/discovery-runs/${id}`);
  const until = async (
    id: string,
    done: (run: DiscoveryRunView) => boolean,
  ) => {
    for (const deadline = Date.now() + 60_000; Date.now() < deadline;) {
      const run = await getRun(id);
      if (done(run)) return run;
      await sleep(200);
    }
    throw new Error(`Run ${id} did not reach the expected state`);
  };
  const ended = (id: string) => until(id, (run) => run.completedAt !== null);
  const crawl = (
    overrides: Partial<typeof DISCOVERY_LIMITS>,
    startPaths: string[] = [],
    signal = new AbortController().signal,
  ) => {
    const saved: CrawledPage[] = [];
    return crawler.crawl(
      {
        baseUrl: BASE_URL,
        startPaths,
        allowedHosts: ['shop.example.com'],
        limits: { ...DISCOVERY_LIMITS, requestIntervalMs: 0, ...overrides },
      },
      (page) => Promise.resolve(void saved.push(page)),
      signal,
    );
  };

  beforeAll(async () => {
    if (!hasDb) return;
    site = await startTestSite();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HostResolver)
      .useValue(resolver)
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
    await app.get<Queue>(getQueueToken(DISCOVERY_QUEUE)).obliterate({
      force: true,
    });
    worker = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(HostResolver)
      .useValue(resolver)
      .overrideProvider(TargetConnector)
      .useValue(connector)
      .compile();
    await worker.init();
    crawler = worker.get(SiteCrawler, { strict: false });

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
    owner = await register('crawl-owner');
    stranger = await register('crawl-stranger');
    const post = async (path: string, body: object) => {
      const res = await http().post(path).set(auth()).send(body).expect(201);
      return (res.body as { id: string }).id;
    };
    project = `/api/projects/${await post('/api/projects', { name: 'Shop' })}`;
    connectionId = await post(`${project}/connections`, {
      name: 'Shop',
      kind: 'BOTH',
      allowedHosts: ['shop.example.com'],
      authorizationConfirmed: true,
    });
    environmentId = await post(
      `${project}/connections/${connectionId}/environments`,
      { name: 'Staging', type: 'STAGING', baseUrl: BASE_URL },
    );
    const openapi = {
      openapi: '3.0.3',
      info: { title: 'Shop', version: '1' },
      paths: { '/api/users/{name}': { get: { summary: 'Find a user' } } },
    };
    await http()
      .post(`${project}/api-imports`)
      .set(auth())
      .field('connectionId', connectionId)
      .attach('file', Buffer.from(JSON.stringify(openapi)), 'api.json')
      .expect(201);
  });

  afterAll(async () => {
    await worker?.close();
    await resetTestDatabase(ds);
    await app?.close();
    await site?.close();
  });

  describe('a full run', () => {
    let run: DiscoveryRunView;
    let pages: DiscoveredPageSummary[];
    const byPath = (path: string) => pages.filter((page) => page.path === path);

    beforeAll(async () => {
      if (!hasDb) return;
      const res = await start({ startPaths: ['/search'] }).expect(202);
      const queued = res.body as DiscoveryRunView;
      expect(queued).toMatchObject({ status: 'QUEUED', startedAt: null });
      await start().expect(409);
      run = await ended(queued.id);
      pages = (
        await get<Paginated<DiscoveredPageSummary>>(
          `/discovered-pages?runId=${run.id}&limit=100`,
        )
      ).items;
    });

    maybe('finishes and stores each page once', () => {
      expect(run).toMatchObject({ status: 'COMPLETED', errorSummary: null });
      expect(run.summaryJson).toMatchObject({
        pages: pages.length,
        stoppedBy: null,
      });
      expect(byPath('/')).toMatchObject([
        { title: 'Test shop', status: 'ACCESSIBLE', httpStatus: 200, depth: 0 },
      ]);
      expect(
        byPath('/products').filter(({ url }) => url.includes('page=')),
      ).toHaveLength(1);
      expect(byPath('/hidden-page')).toHaveLength(1);
      const products = pages.filter(({ path }) => /^\/products\/\d/.test(path));
      expect(products).toHaveLength(3);
    });

    maybe('marks what it could not see instead of guessing', () => {
      expect(byPath('/account')).toMatchObject([
        { status: 'PROTECTED', title: null },
      ]);
      expect(byPath('/secret')).toMatchObject([
        { status: 'PROTECTED', httpStatus: 403 },
      ]);
      expect(byPath('/broken')).toMatchObject([
        { status: 'INACCESSIBLE', httpStatus: 500 },
      ]);
      expect(byPath('/old')).toMatchObject([
        { status: 'REDIRECTED', detail: `Redirects to ${BASE_URL}/products` },
      ]);
      expect(byPath('/away')).toMatchObject([
        {
          status: 'REDIRECTED',
          detail: 'Redirects to another site: http://169.254.169.254',
        },
      ]);
    });

    maybe('stores visible elements without values or secrets', async () => {
      const [{ id }] = byPath('/login');
      const login = await get<DiscoveredPageView>(`/discovered-pages/${id}`);
      expect(login).toMatchObject({
        pageType: 'Login',
        moduleCandidate: 'Authentication',
      });
      expect(login.elementsJson?.forms).toEqual([
        {
          name: null,
          method: 'POST',
          action: `${BASE_URL}/session`,
          fields: [
            { label: 'Email', name: 'email', type: 'email', required: true },
            {
              label: 'Password',
              name: 'password',
              type: 'password',
              required: false,
            },
          ],
          buttons: ['Sign in'],
        },
      ]);
      const home = await get<DiscoveredPageView>(
        `/discovered-pages/${byPath('/')[0].id}`,
      );
      expect(home.elementsJson?.links).toContainEqual({
        text: 'Partner',
        url: 'https://other.example.org/',
        external: true,
      });
      const rows: unknown = await ds.query(
        'SELECT r::text, p::text, e::text FROM discovery_runs r LEFT JOIN discovered_pages p ON true LEFT JOIN api_endpoints e ON true',
      );
      expect(JSON.stringify(rows)).not.toContain(SECRET);
      expect(JSON.stringify(rows)).not.toContain('me@x.com');
    });

    maybe('only ever reads from the site', () => {
      expect(site.hits.filter((hit) => !hit.startsWith('GET '))).toEqual([]);
      for (const path of ['/logout', '/cart', '/guide.pdf', '/internal']) {
        expect(site.hits).not.toContain(`GET ${path}`);
      }
      expect(run.summaryJson?.skippedLinks).toEqual([
        `${BASE_URL}/logout`,
        `${BASE_URL}/cart?action=delete&id=1`,
      ]);
    });

    maybe('contacts nothing but checked addresses of allowed hosts', () => {
      expect(new Set(dialled)).toEqual(new Set(['93.184.216.34']));
      expect(run.summaryJson?.blockedHosts).toEqual(
        expect.arrayContaining([
          '127.0.0.1',
          '169.254.169.254',
          'tracker.example.org',
        ]),
      );
    });

    maybe('lists observed API calls without touching imports', async () => {
      const endpoints = await ds
        .getRepository(ApiEndpoint)
        .find({ where: { connectionId }, order: { path: 'ASC' } });
      expect(endpoints).toMatchObject([
        {
          method: 'GET',
          path: '/api/orders/{id}',
          source: 'OBSERVED',
          discoveryRunId: run.id,
          parametersJson: [{ in: 'path', name: 'id', required: true }],
        },
        {
          method: 'GET',
          path: '/api/products',
          parametersJson: [
            { in: 'query', name: 'category', required: false },
            { in: 'query', name: 'token', required: false },
          ],
          responseExamplesJson: [
            { status: '200', contentType: 'application/json' },
          ],
        },
        {
          path: '/api/users/{name}',
          source: 'OPENAPI',
          summary: 'Find a user',
          authType: null,
          discoveryRunId: null,
        },
        {
          method: 'POST',
          path: '/api/visits',
          requestSchemaJson: { contentType: 'application/json' },
          responseExamplesJson: [],
        },
      ]);
      expect(run.summaryJson).toMatchObject({
        endpointsAdded: 3,
        endpointsSeen: 4,
      });
    });

    maybe('filters pages and audits the run', async () => {
      const found = await get<Paginated<DiscoveredPageSummary>>(
        '/discovered-pages?status=PROTECTED&search=acc',
      );
      expect(found.items.map(({ path }) => path)).toEqual(['/account']);
      expect(found.items[0]).not.toHaveProperty('elementsJson');
      const log = await ds
        .getRepository(AuditLog)
        .findOneByOrFail({ entityType: 'DiscoveryRun', entityId: run.id });
      expect(log.action).toBe('CREATE');
    });
  });

  maybe('checks input, identity and ownership', async () => {
    await start({ maxPages: 51 }).expect(400);
    await start({ maxDepth: 4 }).expect(400);
    for (const path of ['login', '//evil.com', '/\\evil.com']) {
      await start({ startPaths: [path] }).expect(400);
    }
    await start({}, stranger).expect(404);
    await http().get(`${project}/discovery-runs`).expect(401);
    const { items } = await get<Paginated<DiscoveryRunView>>('/discovery-runs');
    const run = `${project}/discovery-runs/${items[0].id}`;
    await http().get(run).set(auth(stranger)).expect(404);
    await http().post(`${run}/cancel`).set(auth(stranger)).expect(404);
    await http()
      .get(`${project}/discovered-pages`)
      .set(auth(stranger))
      .expect(404);
  });

  maybe('cancels a running crawl quickly and keeps its pages', async () => {
    const { id } = (await start({ maxDepth: 0, startPaths: ['/slow'] }))
      .body as DiscoveryRunView;
    await until(id, () => site.hits.includes('GET /slow'));
    const cancel = () =>
      http().post(`${project}/discovery-runs/${id}/cancel`).set(auth());
    await cancel().expect(200);
    await cancel().expect(409);
    // The summary appears once the worker has really stopped.
    const run = await until(id, ({ summaryJson }) => summaryJson !== null);
    expect(run).toMatchObject({
      status: 'CANCELLED',
      summaryJson: { pages: 1, stoppedBy: null },
    });
  });

  maybe('retries an unexpected failure once, then reports it', async () => {
    const spy = jest
      .spyOn(crawler, 'crawl')
      .mockRejectedValueOnce(new Error('browser crashed'));
    const first = (await start({ maxPages: 1 })).body as DiscoveryRunView;
    expect(await ended(first.id)).toMatchObject({ status: 'COMPLETED' });
    expect(spy).toHaveBeenCalledTimes(2);

    spy.mockRejectedValue(new Error('secret internal detail'));
    const second = (await start()).body as DiscoveryRunView;
    expect(await ended(second.id)).toMatchObject({
      status: 'FAILED',
      errorSummary: 'The crawler stopped unexpectedly. Try again.',
    });
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
  });

  maybe('refuses a host that now points to a private address', async () => {
    const spy = jest.spyOn(resolver, 'resolve').mockResolvedValue(['10.0.0.1']);
    const { id } = (await start()).body as DiscoveryRunView;
    const run = await ended(id);
    spy.mockRestore();
    expect(run.status).toBe('FAILED');
    expect(run.errorSummary).toMatch(/private or reserved address/);
  });

  maybe('reports a queue that is not available', async () => {
    const queue = app.get<Queue>(getQueueToken(DISCOVERY_QUEUE));
    const spy = jest.spyOn(queue, 'add').mockRejectedValue(new Error('down'));
    await start().expect(503);
    spy.mockRestore();
    const { items } = await get<Paginated<DiscoveryRunView>>(
      '/discovery-runs?limit=1',
    );
    expect(items[0].status).toBe('FAILED');
  });

  maybe('stops at the page, depth, time and data limits', async () => {
    const few = await crawl({ maxPages: 2 });
    expect(few.pages).toHaveLength(2);
    expect(few.stoppedBy).toBe('PAGES');

    const shallow = await crawl({ maxDepth: 0 });
    expect(shallow.pages.map(({ path }) => path)).toContain('/');
    expect(shallow.pages.every(({ path }) => path !== '/products')).toBe(true);

    const began = Date.now();
    const late = await crawl({ maxDurationMs: 4000 }, ['/slow']);
    expect(late.stoppedBy).toBe('TIME');
    expect(Date.now() - began).toBeLessThan(10_000);

    expect((await crawl({ maxDownloadBytes: 500 })).stoppedBy).toBe('DATA');
  });

  maybe('waits between pages and reports a page that times out', async () => {
    const began = Date.now();
    const { pages } = await crawl(
      { maxPages: 3, requestIntervalMs: 1500, pageTimeoutMs: 1000 },
      ['/slow'],
    );
    expect(pages.find(({ path }) => path === '/slow')).toMatchObject({
      status: 'INACCESSIBLE',
      detail: 'The page did not load within 1 seconds',
    });
    // Three pages and one retry.
    expect(Date.now() - began).toBeGreaterThan(4500);
  });
});
