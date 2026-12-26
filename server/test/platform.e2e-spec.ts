import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { LatencyService } from '../src/common/metrics/latency.service';
import { RedisService } from '../src/common/redis/redis.service';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

interface Overview {
  projects: { name: string }[];
}

/** What applies to every request: sessions, limits, repeats and compression. */
describe('Platform (e2e)', () => {
  const apps: INestApplication<App>[] = [];
  const password = 'Gaslight-221b';
  const origin = 'http://localhost:5173';

  const start = async (env: Record<string, string> = {}) => {
    const before = { ...process.env };
    Object.assign(process.env, env);
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = mod.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.init();
    process.env = before;
    // The tests must not depend on how fast Redis connects.
    const redis = app.get(RedisService);
    for (let i = 0; i < 50; i += 1) {
      if (await redis.try((client) => client.ping())) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    apps.push(app);
    return app;
  };

  const register = async (app: INestApplication<App>) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: 'Person', email: `p${randomUUID()}@example.com`, password })
      .expect(201);
    const { accessToken } = res.body as { accessToken: string };
    const cookie = res.get('Set-Cookie')?.[0] ?? '';
    return { token: `Bearer ${accessToken}`, cookie };
  };

  let app: INestApplication<App>;
  let http: App;

  beforeAll(async () => {
    app = await start();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await resetTestDatabase(app.get(DataSource));
    for (const each of apps) await each.close();
  });

  describe('session cookie', () => {
    it('signs in without a token that scripts can read, and ends on logout', async () => {
      const { cookie } = await register(app);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Strict/);
      expect(cookie).toMatch(/Path=\/api/);
      expect(cookie).toMatch(/Expires=/);

      const [pair] = cookie.split(';');
      await request(http).get('/api/users/me').set('Cookie', pair).expect(200);
      await request(http)
        .get('/api/users/me')
        .set('Cookie', `${pair}x`)
        .expect(401);

      const out = await request(http).post('/api/auth/logout').expect(200);
      expect(out.get('Set-Cookie')?.[0]).toMatch(/verityqa_session=;.*1970/);
    });

    it('is only sent over HTTPS in production', async () => {
      process.env.COOKIE_SECURE = 'true';
      const { cookie } = await register(app);
      delete process.env.COOKIE_SECURE;
      expect(cookie).toMatch(/Secure/);
    });

    it('refuses changes that another address asks for', async () => {
      const [pair] = (await register(app)).cookie.split(';');
      const create = (from: string) =>
        request(http)
          .post('/api/projects')
          .set({ Cookie: pair, Origin: from })
          .send({ name: 'Mine' });
      await create('http://localhost:9999').expect(403);
      await create(origin).expect(201);
    });
  });

  it('sends security headers and does not name its framework', async () => {
    for (const path of ['/api', '/api/users/me', '/api/unknown']) {
      const res = await request(http).get(path);
      expect(res.get('Content-Security-Policy')).toContain(
        "default-src 'none'",
      );
      expect(res.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.get('X-Frame-Options')).toBe('DENY');
      expect(res.get('Cache-Control')).toBe('private, no-cache');
      expect(res.get('X-Powered-By')).toBeUndefined();
    }
  });

  it('compresses answers with Brotli', async () => {
    const { token } = await register(app);
    for (let i = 0; i < 6; i += 1) {
      await request(http)
        .post('/api/projects')
        .set('Authorization', token)
        .send({ name: `Project ${i}`, description: 'Text '.repeat(40) })
        .expect(201);
    }
    const get = (encoding: string) =>
      request(http)
        .get('/api/projects')
        .set({ Authorization: token, 'Accept-Encoding': encoding });
    expect((await get('br')).get('Content-Encoding')).toBe('br');
    expect((await get('gzip')).get('Content-Encoding')).toBe('gzip');
    expect((await get('identity')).get('Content-Encoding')).toBeUndefined();
  });

  describe('Idempotency-Key', () => {
    const create = (token: string, key: string, name = 'Once') =>
      request(http)
        .post('/api/projects')
        .set({ Authorization: token, 'Idempotency-Key': key })
        .send({ name });

    it('answers a repeated request without doing it again', async () => {
      const { token } = await register(app);
      const key = randomUUID();
      const first = await create(token, key).expect(201);
      const again = await create(token, key).expect(201);
      expect(again.body).toEqual(first.body);
      expect(again.get('Idempotency-Replayed')).toBe('true');
      const list = await request(http)
        .get('/api/projects')
        .set('Authorization', token);
      expect((list.body as { total: number }).total).toBe(1);
    });

    it('creates one thing when both requests arrive together', async () => {
      const { token } = await register(app);
      const key = randomUUID();
      const statuses = (
        await Promise.all([create(token, key), create(token, key)])
      ).map(({ status }) => status);
      expect(statuses).toContain(201);
      const list = await request(http)
        .get('/api/projects')
        .set('Authorization', token);
      expect((list.body as { total: number }).total).toBe(1);
    });

    it('refuses a key for another request, and a bad key', async () => {
      const { token } = await register(app);
      const key = randomUUID();
      await create(token, key).expect(201);
      await create(token, key, 'Other').expect(422);
      await create(token, 'short').expect(400);
    });

    it('lets a request that failed be sent again, and keeps users apart', async () => {
      const [one, two] = [await register(app), await register(app)];
      const key = randomUUID();
      await create(one.token, key, '').expect(400);
      const mine = await create(one.token, key).expect(201);
      const other = await create(two.token, key).expect(201);
      expect((other.body as { id: string }).id).not.toBe(
        (mine.body as { id: string }).id,
      );
    });
  });

  it('caches the dashboard, and works it out again after a change', async () => {
    const { token } = await register(app);
    const read = async () =>
      (
        await request(http)
          .get('/api/reports/overview')
          .set('Authorization', token)
          .expect(200)
      ).body as Overview;
    expect((await read()).projects).toEqual([]);

    const query = jest.spyOn(app.get(DataSource).driver, 'createQueryRunner');
    await read();
    const cachedQueries = query.mock.calls.length;
    query.mockRestore();
    // Only the user is looked up.
    expect(cachedQueries).toBeLessThanOrEqual(1);

    await request(http)
      .post('/api/projects')
      .set('Authorization', token)
      .send({ name: 'New' })
      .expect(201);
    expect((await read()).projects).toHaveLength(1);
  });

  it('gives every answer an ID and counts its time', async () => {
    const { token } = await register(app);
    const me = () => request(http).get('/api/users/me');
    const given = await me().set({
      Authorization: token,
      'X-Request-Id': 'from-the-caller',
    });
    expect(given.get('X-Request-Id')).toBe('from-the-caller');
    const bad = await me().set('X-Request-Id', 'no spaces allowed');
    expect(bad.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);

    const latency = await app.get(LatencyService).summarize();
    const found = latency?.find(({ route }) => route === 'GET /api/users/me');
    expect(found?.requests).toBeGreaterThanOrEqual(2);
    expect(found?.p95Ms).toBeGreaterThan(0);
  });

  it('limits sign-in attempts together for all instances', async () => {
    const env = { SIGN_IN_LIMIT_PER_MINUTE: '4', TRUST_PROXY: '1' };
    const instances = [await start(env), await start(env)];
    const ip = `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const attempt = (index: number, from: string) =>
      request(instances[index % 2].getHttpServer())
        .post('/api/auth/login')
        .set('X-Forwarded-For', from)
        .send({ email: 'nobody@example.com', password });
    // A new minute in the middle of the test would start a new count.
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 5000) await new Promise((done) => setTimeout(done, left));

    for (let i = 0; i < 4; i += 1) await attempt(i, ip).expect(401);
    const refused = await attempt(4, ip).expect(429);
    expect(Number(refused.get('Retry-After'))).toBeGreaterThan(0);
    await attempt(5, '10.2.0.1').expect(401);
    await request(instances[0].getHttpServer())
      .get('/api/health/db')
      .set('X-Forwarded-For', ip)
      .expect(200);
  }, 20_000);

  it('works without Redis', async () => {
    const alone = await start({ SIGN_IN_LIMIT_PER_MINUTE: '2' });
    alone.get(RedisService).onApplicationShutdown();
    const { token } = await register(alone);
    const server = alone.getHttpServer();
    await request(server)
      .post('/api/projects')
      .set({ Authorization: token, 'Idempotency-Key': randomUUID() })
      .send({ name: 'No Redis' })
      .expect(201);
    const overview = await request(server)
      .get('/api/reports/overview')
      .set('Authorization', token)
      .expect(200);
    expect((overview.body as Overview).projects).toHaveLength(1);

    const login = () =>
      request(server)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password });
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 5000) await new Promise((done) => setTimeout(done, left));
    await login();
    await login();
    await login().expect(429);
  }, 20_000);
});
