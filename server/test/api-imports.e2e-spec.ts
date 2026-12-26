import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import dns from 'node:dns';
import net from 'node:net';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import type {
  ApiEndpointView,
  ApiImportResult,
  PaginatedApiEndpoints,
} from '../src/api-imports/api-imports.service';
import { AppModule } from '../src/app.module';
import { ApiEndpoint } from '../src/database/entities/api-endpoint.entity';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

const openapi = (paths: object) =>
  JSON.stringify({
    openapi: '3.0.3',
    info: { title: 'Shop API', version: '1' },
    servers: [{ url: 'https://api.example.com' }],
    paths,
  });
const schema = { type: 'object', properties: { name: { type: 'string' } } };
const FIRST = openapi({
  '/users': {
    get: { summary: 'List users' },
    post: {
      summary: 'Create user',
      requestBody: { content: { 'application/json': { schema } } },
    },
  },
  '/users/{id}': { get: { summary: 'Get user' } },
});
const SECOND = openapi({
  '/users': { get: { summary: 'List all users' } },
  '/users/{userId}': { get: { summary: 'Get one user' } },
  '/orders': { get: { summary: 'List orders' } },
});
const COLLECTION = JSON.stringify({
  info: {
    name: 'Shop',
    schema:
      'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    {
      name: 'Create a user',
      event: [{ listen: 'test', script: { exec: ['pm.test("x")'] } }],
      request: { method: 'POST', url: 'https://api.example.com/users' },
    },
  ],
});

describe('API imports (e2e)', () => {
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
  let project = '';
  let connectionId = '';

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = (content: string, token = owner, to = connectionId) =>
    request(app.getHttpServer())
      .post(`${project}/api-imports`)
      .set(auth(token))
      .field('connectionId', to)
      .attach('file', Buffer.from(content), 'api.json');
  const list = async (query = '') => {
    const res = await request(app.getHttpServer())
      .get(`${project}/api-endpoints${query}`)
      .set(auth(owner))
      .expect(200);
    return res.body as PaginatedApiEndpoints;
  };

  beforeAll(async () => {
    if (!hasDb) return;
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);

    const register = async (name: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name,
          email: `${name}${suffix}@ex.com`,
          password: 'Gaslight-221b',
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    };
    owner = await register('import-owner');
    stranger = await register('import-stranger');
    const created = await request(app.getHttpServer())
      .post('/api/projects')
      .set(auth(owner))
      .send({ name: 'Imports project' })
      .expect(201);
    project = `/api/projects/${(created.body as { id: string }).id}`;
    const connection = await request(app.getHttpServer())
      .post(`${project}/connections`)
      .set(auth(owner))
      .send({
        name: 'Shop API',
        kind: 'API',
        allowedHosts: ['api.example.com'],
        authorizationConfirmed: true,
      })
      .expect(201);
    connectionId = (connection.body as { id: string }).id;
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    if (app) await app.close();
  });

  maybe('imports endpoints without contacting them', async () => {
    const lookup = jest.spyOn(dns, 'lookup');
    const connect = jest.spyOn(net.Socket.prototype, 'connect');
    const res = await upload(FIRST).expect(201);
    expect(res.body).toMatchObject({
      source: 'OPENAPI',
      title: 'Shop API',
      created: 3,
      updated: 0,
      skipped: [],
    });
    // The test client and PostgreSQL may connect; the imported host must not.
    const calls = JSON.stringify([lookup.mock.calls, connect.mock.calls]);
    expect(calls).not.toContain('example.com');
    lookup.mockRestore();
    connect.mockRestore();
  });

  maybe('updates matching endpoints and keeps their IDs', async () => {
    const before = await list();
    const res = await upload(SECOND).expect(201);
    expect(res.body).toMatchObject({ created: 1, updated: 2 });
    const after = await list();
    expect(after.total).toBe(4);
    for (const old of before.items) {
      expect(after.items.map(({ id }) => id)).toContain(old.id);
    }
    expect(
      after.items.map((e) => `${e.method} ${e.path} ${e.summary}`),
    ).toEqual([
      'GET /orders List orders',
      'GET /users List all users',
      'POST /users Create user',
      'GET /users/{userId} Get one user',
    ]);
  });

  maybe('adds Postman details without losing the OpenAPI schema', async () => {
    const res = await upload(COLLECTION).expect(201);
    expect(res.body).toMatchObject({ source: 'POSTMAN', updated: 1 });
    // A second import must not replace what OpenAPI described either.
    await upload(COLLECTION).expect(201);
    const { items } = await list('?method=POST');
    expect(items).toHaveLength(1);
    expect(items[0]).not.toHaveProperty('requestSchemaJson');
    const detail = await request(app.getHttpServer())
      .get(`${project}/api-endpoints/${items[0].id}`)
      .set(auth(owner))
      .expect(200);
    const endpoint = detail.body as ApiEndpointView;
    expect(endpoint).toMatchObject({ summary: 'Create a user' });
    expect(endpoint.hasScripts).toBe(true);
    expect(endpoint.requestSchemaJson?.schema).toEqual(schema);
  });

  maybe('filters and pages the list', async () => {
    expect((await list('?search=ORDER')).total).toBe(1);
    expect((await list('?search=%25')).total).toBe(0);
    const page = await list('?limit=2&page=2');
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(4);
    await request(app.getHttpServer())
      .get(`${project}/api-endpoints?method=TRACE`)
      .set(auth(owner))
      .expect(400);
  });

  maybe('runs simultaneous imports without duplicates', async () => {
    const file = openapi({ '/carts': { get: {} }, '/carts/{id}': { get: {} } });
    const results = await Promise.all([upload(file), upload(file)]);
    const bodies = results.map((res) => res.body as ApiImportResult);
    expect(bodies.map(({ created }) => created).sort()).toEqual([0, 2]);
    expect((await list('?search=carts')).total).toBe(2);
  });

  maybe('rejects bad uploads and changes nothing', async () => {
    const endpoints = ds.getRepository(ApiEndpoint);
    const audits = ds.getRepository(AuditLog);
    const count = () => Promise.all([endpoints.count(), audits.count()]);
    const before = await count();

    await upload('{"openapi":').expect(400);
    await upload('{"hello":"world"}').expect(400);
    await upload(FIRST, owner, 'not-a-uuid').expect(400);
    await request(app.getHttpServer())
      .post(`${project}/api-imports`)
      .set(auth(owner))
      .field('connectionId', connectionId)
      .expect(400);
    await upload(' '.repeat(5 * 1024 * 1024 + 1)).expect(413);
    expect(await count()).toEqual(before);
  });

  maybe('enforces authentication and ownership', async () => {
    await upload(FIRST, stranger).expect(404);
    await request(app.getHttpServer())
      .get(`${project}/api-endpoints`)
      .set(auth(stranger))
      .expect(404);
    const { items } = await list();
    await request(app.getHttpServer())
      .get(`${project}/api-endpoints/${items[0].id}`)
      .set(auth(stranger))
      .expect(404);
    await request(app.getHttpServer())
      .get(`${project}/api-endpoints`)
      .expect(401);
  });

  maybe('audits imports and blocks archived connections', async () => {
    const log = await ds.getRepository(AuditLog).findOneOrFail({
      where: { entityType: 'ApiImport', entityId: connectionId },
      order: { createdAt: 'ASC' },
    });
    expect(log.safeMetadata).toMatchObject({ source: 'OPENAPI', created: 3 });
    await request(app.getHttpServer())
      .delete(`${project}/connections/${connectionId}`)
      .set(auth(owner))
      .expect(200);
    await upload(FIRST).expect(409);
  });
});
