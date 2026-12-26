import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { DiscoveredPage } from '../src/database/entities/discovered-page.entity';
import {
  DiscoveredPageStatus,
  DiscoveryRunStatus,
} from '../src/database/entities/discovery.enums';
import { DiscoveryRun } from '../src/database/entities/discovery-run.entity';
import { ApplicationModule } from '../src/database/entities/requirement.enums';
import type { Paginated } from '../src/discovery/discovery.service';
import type {
  RequirementDetails,
  RequirementView,
} from '../src/requirements/requirements.service';
import type { ModuleEvidence } from '../src/requirements/scope-analysis';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

const DESCRIPTION =
  'Test whether users can add products to their cart, update quantities and remove products.';

describe('Requirements (e2e)', () => {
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
  let project = '';
  let connectionId = '';
  let environmentId = '';

  const http = () => request(app.getHttpServer());
  const auth = (token = owner) => ({ Authorization: `Bearer ${token}` });
  const body = {
    description: DESCRIPTION,
    modules: ['Authentication', 'Checkout'],
    testTypes: ['FUNCTIONAL', 'NEGATIVE', 'EDGE_CASE'],
  };
  const create = async (overrides: object = {}) => {
    const res = await http()
      .post(`${project}/requirements`)
      .set(auth())
      .send({ ...body, ...overrides })
      .expect(201);
    return res.body as RequirementDetails;
  };
  const url = (id: string) => `${project}/requirements/${id}`;
  const patch = (id: string, changes: object) =>
    http().patch(url(id)).set(auth()).send(changes);
  const approve = (id: string) =>
    http()
      .post(`${url(id)}/approve`)
      .set(auth());
  const get = async (id: string) => {
    const res = await http().get(url(id)).set(auth()).expect(200);
    return res.body as RequirementDetails;
  };
  const cartOf = ({ analysis }: RequirementDetails) =>
    analysis.modules.find(
      ({ module }) => module === ApplicationModule.SHOPPING_CART,
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(HostResolver)
      .useValue({ resolve: () => Promise.resolve(['93.184.216.34']) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    if (!hasDb) return;
    ds = moduleRef.get(DataSource);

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
    owner = await register('req-owner');
    stranger = await register('req-stranger');
    const post = async (path: string, data: object) => {
      const res = await http().post(path).set(auth()).send(data).expect(201);
      return (res.body as { id: string }).id;
    };
    projectId = await post('/api/projects', { name: 'ShopLite QA' });
    project = `/api/projects/${projectId}`;
    connectionId = await post(`${project}/connections`, {
      name: 'Shop',
      kind: 'WEBSITE',
      allowedHosts: ['shop.example.com'],
      authorizationConfirmed: true,
    });
    environmentId = await post(
      `${project}/connections/${connectionId}/environments`,
      { name: 'Staging', type: 'STAGING', baseUrl: 'https://shop.example.com' },
    );
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    await app.close();
  });

  const discover = async (
    pages: { path: string; module: string; status?: DiscoveredPageStatus }[],
  ) => {
    const run = await ds.manager.save(
      ds.manager.create(DiscoveryRun, {
        projectId,
        connectionId,
        environmentId,
        baseUrl: 'https://shop.example.com',
        startPaths: [],
        limitsJson: {} as DiscoveryRun['limitsJson'],
        status: DiscoveryRunStatus.COMPLETED,
        startedAt: new Date(),
        completedAt: new Date(),
      }),
    );
    await ds.manager.save(
      pages.map(({ path, module, status }) =>
        ds.manager.create(DiscoveredPage, {
          discoveryRunId: run.id,
          projectId,
          connectionId,
          url: `https://shop.example.com${path}`,
          path,
          title: path,
          status: status ?? DiscoveredPageStatus.ACCESSIBLE,
          depth: 0,
          moduleCandidate: module,
        }),
      ),
    );
  };

  maybe('explains the Shopping Cart suggestion without adding it', async () => {
    const requirement = await create();
    expect(requirement).toMatchObject({
      status: 'DRAFT',
      source: 'DEVELOPER',
      modules: ['Authentication', 'Checkout'],
      suggestedModules: ['Shopping Cart'],
    });
    expect(cartOf(requirement)).toMatchObject({
      decision: 'SUGGESTED',
      basis: 'ASSUMPTION',
      reason: 'Your text mentions "cart".',
    });
    expect(requirement.analysis.questions.join()).toContain('Shopping Cart');

    const refused = await approve(requirement.id).expect(409);
    expect((refused.body as { message: string }).message).toContain(
      'Shopping Cart',
    );
    expect(await get(requirement.id)).toMatchObject({
      status: 'DRAFT',
      modules: ['Authentication', 'Checkout'],
    });
  });

  maybe('approves once the suggestion is accepted', async () => {
    const { id } = await create();
    await patch(id, {
      modules: ['Authentication', 'Checkout', 'Shopping Cart'],
    }).expect(200);
    const approved = (await approve(id).expect(200)).body as RequirementDetails;
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvedAt).not.toBeNull();
    expect(approved.approvedById).toBe(approved.createdById);

    const logs = await ds.manager.find(AuditLog, {
      where: { entityId: id },
      order: { createdAt: 'ASC' },
    });
    expect(logs.map(({ action }) => action)).toEqual([
      'CREATE',
      'UPDATE',
      'UPDATE',
    ]);
    expect(JSON.stringify(logs)).not.toContain('quantities');
  });

  maybe('remembers a declined suggestion', async () => {
    const { id } = await create();
    const res = await patch(id, { declinedModules: ['Shopping Cart'] });
    const declined = res.body as RequirementDetails;
    expect(declined.suggestedModules).toEqual([]);
    expect(cartOf(declined)?.decision).toBe('DECLINED');
    await approve(id).expect(200);

    // Changing one's mind takes it off the declined list.
    const added = await patch(id, { modules: ['Shopping Cart'] }).expect(200);
    expect(added.body).toMatchObject({
      declinedModules: [],
      modules: ['Shopping Cart'],
      status: 'DRAFT',
    });
    await patch(id, { declinedModules: ['Shopping Cart'] }).expect(400);
  });

  maybe('asks for approval again when the scope changes', async () => {
    const { id } = await create({ modules: ['Shopping Cart'] });
    await approve(id).expect(200);
    const same = await patch(id, { modules: ['Shopping Cart'] }).expect(200);
    expect(same.body).toMatchObject({ status: 'APPROVED' });

    const changed = await patch(id, {
      description: `${DESCRIPTION} Then pay by credit card.`,
    }).expect(200);
    expect(changed.body).toMatchObject({
      status: 'DRAFT',
      approvedAt: null,
      suggestedModules: ['Payments'],
    });
    await approve(id).expect(409);
  });

  maybe('compares the scope with the newest evidence', async () => {
    const { id } = await create();
    await discover([
      { path: '/cart', module: 'Shopping Cart' },
      { path: '/login', module: 'Authentication' },
    ]);
    const file = Buffer.from(
      JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Shop', version: '1' },
        paths: {
          '/cart/items': {
            post: { responses: { 201: { description: 'ok' } } },
          },
        },
      }),
    );
    await http()
      .post(`${project}/api-imports`)
      .set(auth())
      .field('connectionId', connectionId)
      .attach('file', file, 'shop.json')
      .expect(201);

    const found = await get(id);
    expect(cartOf(found)).toMatchObject({
      basis: 'DISCOVERED',
      pageCount: 1,
      endpointCount: 1,
      pages: [{ path: '/cart' }],
      endpoints: [{ method: 'POST', path: '/cart/items' }],
    });
    expect(found.analysis.questions).toEqual([
      expect.stringContaining('Checkout') as string,
    ]);

    // A newer run found the cart page broken, so it no longer counts.
    await discover([
      {
        path: '/cart',
        module: 'Shopping Cart',
        status: DiscoveredPageStatus.INACCESSIBLE,
      },
    ]);
    expect(cartOf(await get(id))?.pageCount).toBe(0);

    const modules = (
      await http().get(`${project}/modules`).set(auth()).expect(200)
    ).body as ModuleEvidence[];
    expect(modules).toHaveLength(11);
    expect(
      modules.find(({ module }) => module === ApplicationModule.AUTHENTICATION),
    ).toMatchObject({ basis: 'DISCOVERED', pageCount: 1 });
  });

  maybe.each([
    ['an empty description', { description: '   ' }],
    ['an unknown module', { modules: ['Weather'] }],
    ['no test types', { testTypes: [] }],
    ['an unknown test type', { testTypes: ['MAGIC'] }],
    ['a null module list', { modules: null }],
    ['a status set by the client', { status: 'APPROVED' }],
  ])('rejects %s', async (_name, overrides) => {
    await http()
      .post(`${project}/requirements`)
      .set(auth())
      .send({ ...body, ...overrides })
      .expect(400);
  });

  maybe('searches, filters and archives', async () => {
    const { id } = await create({
      description: 'The contact form rejects 100% empty messages.',
      modules: ['Support'],
    });
    const list = async (query: string) => {
      const res = await http()
        .get(`${project}/requirements?${query}`)
        .set(auth())
        .expect(200);
      return (res.body as Paginated<RequirementView>).items.map((r) => r.id);
    };
    expect(await list('search=100%25')).toEqual([id]);
    await http().delete(url(id)).set(auth()).expect(200);
    await http().delete(url(id)).set(auth()).expect(200);
    expect(await list('search=100%25')).toEqual([]);
    expect(await list('status=ARCHIVED')).toEqual([id]);
    await patch(id, { modules: ['Search'] }).expect(409);
    await approve(id).expect(409);
  });

  maybe('is private to the project owner', async () => {
    const { id } = await create();
    const other = auth(stranger);
    await http().get(url(id)).set(other).expect(404);
    await http().patch(url(id)).set(other).send({ modules: [] }).expect(404);
    await http()
      .post(`${url(id)}/approve`)
      .set(other)
      .expect(404);
    await http().delete(url(id)).set(other).expect(404);
    await http().get(`${project}/requirements`).set(other).expect(404);
    await http().get(`${project}/modules`).set(other).expect(404);
    await http()
      .post(`${project}/requirements`)
      .set(other)
      .send(body)
      .expect(404);
    await http().get(url(id)).expect(401);
  });
});
