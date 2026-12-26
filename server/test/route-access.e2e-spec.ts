import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

const PUBLIC = [
  'GET /api',
  'GET /api/health/db',
  'GET /api/auth/options',
  'POST /api/auth/google',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'POST /api/auth/register',
  'POST /api/auth/register/confirm',
];

/**
 * Asks every route that exists, so a new one that somebody forgets to protect
 * fails here.
 */
describe('Access to every route (e2e)', () => {
  let app: INestApplication<App>;
  let routes: { method: string; path: string; name: string }[];

  const send = (method: string, path: string, token?: string) => {
    const call = request(app.getHttpServer())[
      method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete'
    ](path);
    return token ? call.set('Authorization', token) : call;
  };
  const register = async () => {
    const res = await send('POST', '/api/auth/register')
      .send({
        name: 'Person',
        email: `p${randomUUID()}@example.com`,
        password: 'Gaslight-221b',
      })
      .expect(201);
    return `Bearer ${(res.body as { accessToken: string }).accessToken}`;
  };
  const failures = async (
    checked: typeof routes,
    allowed: number[],
    token?: string,
    projectId: string = randomUUID(),
  ) => {
    const wrong: string[] = [];
    for (const { method, path, name } of checked) {
      const url = path
        .replace(':projectId', projectId)
        .replace('projects/:id', `projects/${projectId}`)
        .replace(/:\w+/g, () => randomUUID());
      const { status } = await send(method, url, token);
      if (!allowed.includes(status)) wrong.push(`${name} answered ${status}`);
    }
    return wrong;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    const express = app.getHttpAdapter().getInstance() as {
      router: { stack: Layer[] };
    };
    routes = express.router.stack.flatMap(({ route }) =>
      route
        ? Object.keys(route.methods).map((key) => {
            const method = key.toUpperCase();
            return {
              method,
              path: route.path,
              name: `${method} ${route.path}`,
            };
          })
        : [],
    );
  });

  afterAll(async () => {
    await resetTestDatabase(app.get(DataSource));
    await app.close();
  });

  it('answers only the public routes without a session', async () => {
    const names = routes.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(PUBLIC));
    expect(routes.length).toBeGreaterThan(60);
    const others = routes.filter(({ name }) => !PUBLIC.includes(name));
    expect(await failures(others, [401])).toEqual([]);
  });

  it('refuses every administration route to a developer', async () => {
    const admin = routes.filter(({ path }) => path.startsWith('/api/admin'));
    expect(admin.length).toBeGreaterThan(8);
    expect(await failures(admin, [403], await register())).toEqual([]);
  });

  it("never opens another developer's project", async () => {
    const created = await send('POST', '/api/projects', await register())
      .send({ name: 'Private' })
      .expect(201);
    const { id } = created.body as { id: string };
    const ofProject = routes.filter(({ path }) =>
      /^\/api\/projects\/:/.test(path),
    );
    expect(ofProject.length).toBeGreaterThan(40);
    // 400: the empty body or query is refused before the project is looked up.
    const stranger = await register();
    expect(await failures(ofProject, [400, 404], stranger, id)).toEqual([]);
    const reads = ofProject.filter(
      ({ method, path }) => method === 'GET' && !path.endsWith('-comparison'),
    );
    expect(await failures(reads, [404], stranger, id)).toEqual([]);
  });
});
