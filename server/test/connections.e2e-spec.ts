import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import type {
  ConnectionView,
  EnvironmentView,
  PaginatedConnections,
} from '../src/connections/connection.views';
import { CredentialsCipher } from '../src/connections/credentials-cipher';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { UserRole } from '../src/database/entities/user-role.enum';
import { UserStatus } from '../src/database/entities/user-status.enum';
import { User } from '../src/database/entities/user.entity';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

describe('Connections (e2e)', () => {
  let app: INestApplication<App>;
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const password = 'Gaslight-221b';
  const suffix = Date.now();
  const dns: Record<string, string[]> = {
    'rebind.example.com': ['93.184.216.34', '10.0.0.1'],
    'missing.example.com': [],
  };
  let owner = '';
  let stranger = '';
  let admin = '';
  let connections = '';
  let connection: ConnectionView;
  let environment: EnvironmentView;

  type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
  const call = (method: Method, path: string, token = owner) =>
    request(app.getHttpServer())
      [method](path)
      .set({ Authorization: `Bearer ${token}` });
  const connectionBody = (extra: object = {}) => ({
    name: 'Shop website',
    kind: 'WEBSITE',
    allowedHosts: [
      'Staging.example.com',
      'www.example.com',
      'rebind.example.com',
      'missing.example.com',
    ],
    authorizationConfirmed: true,
    ...extra,
  });

  beforeAll(async () => {
    if (!hasDb) return;
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString(
      'base64',
    );
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HostResolver)
      .useValue({
        resolve: (host: string) =>
          Promise.resolve(dns[host] ?? ['93.184.216.34']),
      })
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);

    const register = async (name: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name, email: `${name}${suffix}@ex.com`, password })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    };
    owner = await register('conn-owner');
    stranger = await register('conn-stranger');
    const users = ds.getRepository(User);
    const email = `conn-admin${suffix}@ex.com`;
    await users.save(
      users.create({
        name: 'Admin',
        email,
        passwordHash: await bcrypt.hash(password, 4),
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    );
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    admin = (login.body as { accessToken: string }).accessToken;

    const project = await call('post', '/api/projects')
      .send({ name: 'Connections project' })
      .expect(201);
    connections = `/api/projects/${(project.body as { id: string }).id}/connections`;
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    if (app) await app.close();
  });

  maybe('creates a connection with normalized hosts', async () => {
    const res = await call('post', connections)
      .send(connectionBody())
      .expect(201);
    connection = res.body as ConnectionView;
    expect(connection.allowedHosts[0]).toBe('staging.example.com');
    expect(connection.status).toBe('ACTIVE');
    expect(connection.environments).toEqual([]);
  });

  maybe('rejects invalid connections and duplicate names', async () => {
    for (const body of [
      connectionBody({ authorizationConfirmed: false }),
      connectionBody({ allowedHosts: [] }),
      connectionBody({ allowedHosts: ['localhost'] }),
      connectionBody({ allowedHosts: ['*.example.com'] }),
      connectionBody({ kind: 'DATABASE' }),
    ]) {
      await call('post', connections).send(body).expect(400);
    }
    await call('post', connections)
      .send(connectionBody({ name: 'SHOP website' }))
      .expect(409);
  });

  maybe('requires a token and hides other users’ connections', async () => {
    const path = `${connections}/${connection.id}`;
    await request(app.getHttpServer()).get(connections).expect(401);
    await call('get', connections, stranger).expect(404);
    await call('post', connections, stranger)
      .send(connectionBody({ name: 'Mine now' }))
      .expect(404);
    await call('get', path, stranger).expect(404);
    await call('patch', path, stranger).send({ name: 'Stolen' }).expect(404);
    await call('delete', path, stranger).expect(404);
    await call('post', `${path}/environments`, stranger)
      .send({
        name: 'Other',
        type: 'STAGING',
        baseUrl: 'https://www.example.com',
      })
      .expect(404);
    // Administrators are strangers here too.
    await call('get', path, admin).expect(404);
    await call('delete', path, admin).expect(404);
  });

  maybe('does not reach a connection through another project', async () => {
    const other = await call('post', '/api/projects', stranger)
      .send({ name: 'Stranger project' })
      .expect(201);
    const otherId = (other.body as { id: string }).id;
    await call(
      'get',
      `/api/projects/${otherId}/connections/${connection.id}`,
      stranger,
    ).expect(404);
  });

  maybe('creates environments, with production disabled', async () => {
    const path = `${connections}/${connection.id}/environments`;
    const res = await call('post', path)
      .send({
        name: 'Staging',
        type: 'STAGING',
        baseUrl: 'https://STAGING.example.com/',
        configJson: { locale: 'en' },
      })
      .expect(201);
    environment = res.body as EnvironmentView;
    expect(environment).toMatchObject({
      baseUrl: 'https://staging.example.com',
      status: 'ENABLED',
      verificationStatus: 'UNVERIFIED',
      hasCredentials: false,
    });
    const production = await call('post', path)
      .send({
        name: 'Live',
        type: 'PRODUCTION',
        baseUrl: 'https://www.example.com',
      })
      .expect(201);
    expect((production.body as EnvironmentView).status).toBe('DISABLED');
    await call('post', path)
      .send({
        name: 'Copy',
        type: 'TESTING',
        baseUrl: 'https://staging.example.com',
      })
      .expect(409);
  });

  maybe('rejects unsafe targets and secrets in configJson', async () => {
    const path = `${connections}/${connection.id}/environments`;
    const base = { name: 'Bad', type: 'TESTING' };
    for (const baseUrl of [
      'ftp://www.example.com',
      'http://127.0.0.1',
      'http://169.254.169.254',
      'https://evil.com',
      'https://rebind.example.com',
      'https://missing.example.com',
    ]) {
      await call('post', path)
        .send({ ...base, baseUrl })
        .expect(400);
    }
    await call('post', path)
      .send({
        ...base,
        baseUrl: 'https://www.example.com/app',
        configJson: { nested: [{ apiKey: 'x' }] },
      })
      .expect(400);
  });

  maybe('enables production only with confirmation', async () => {
    const list = await call('get', connections).expect(200);
    const body = list.body as PaginatedConnections;
    expect(body.total).toBe(1);
    const live = body.items[0].environments.find((e) => e.name === 'Live')!;
    const path = `${connections}/${connection.id}/environments/${live.id}`;
    await call('patch', path).send({ status: 'ENABLED' }).expect(400);
    const res = await call('patch', path)
      .send({ status: 'ENABLED', confirmProduction: true })
      .expect(200);
    expect((res.body as EnvironmentView).status).toBe('ENABLED');

    // An enabled environment cannot quietly become production.
    const other = `${connections}/${connection.id}/environments/${environment.id}`;
    const changed = await call('patch', other)
      .send({ type: 'PRODUCTION' })
      .expect(200);
    expect((changed.body as EnvironmentView).status).toBe('DISABLED');
    await call('patch', other)
      .send({ type: 'STAGING', status: 'ENABLED' })
      .expect(200);
  });

  maybe('keeps hosts that environments still use', async () => {
    const path = `${connections}/${connection.id}`;
    await call('patch', path)
      .send({ allowedHosts: ['www.example.com'] })
      .expect(409);
    await call('patch', path).send({ name: null }).expect(400);
    const res = await call('patch', path)
      .send({ name: 'Shop', kind: 'BOTH' })
      .expect(200);
    expect((res.body as ConnectionView).environments).toHaveLength(2);
  });

  maybe('resets verification when the base URL changes', async () => {
    await ds.query(
      `UPDATE environments SET verification_status='VERIFIED', verified_at=now() WHERE id=$1`,
      [environment.id],
    );
    const path = `${connections}/${connection.id}/environments/${environment.id}`;
    const renamed = await call('patch', path)
      .send({ name: 'Staging EU' })
      .expect(200);
    expect((renamed.body as EnvironmentView).verificationStatus).toBe(
      'VERIFIED',
    );
    const moved = await call('patch', path)
      .send({ baseUrl: 'https://staging.example.com/v2' })
      .expect(200);
    expect(moved.body).toMatchObject({
      verificationStatus: 'UNVERIFIED',
      verifiedAt: null,
    });
  });

  maybe('encrypts test accounts and never returns them', async () => {
    const path = `${connections}/${connection.id}/environments/${environment.id}`;
    const account = { username: 'qa-user', password: 'Very-Secret-1' };
    const res = await call('put', `${path}/credentials`)
      .send(account)
      .expect(200);
    const list = await call('get', connections).expect(200);
    for (const text of [res.text, list.text]) {
      expect(text).not.toContain(account.password);
      expect(text).not.toContain(account.username);
      expect(text).not.toContain('credentialsEncrypted');
    }
    expect((res.body as EnvironmentView).hasCredentials).toBe(true);

    const rows: { credentials_encrypted: string }[] = await ds.query(
      'SELECT credentials_encrypted FROM environments WHERE id=$1',
      [environment.id],
    );
    const stored = rows[0].credentials_encrypted;
    expect(stored).not.toContain(account.password);
    expect(app.get(CredentialsCipher).decrypt(stored, environment.id)).toEqual(
      account,
    );

    // An unrelated edit keeps the account.
    const edit = await call('patch', path).send({ name: 'Staging' });
    expect((edit.body as EnvironmentView).hasCredentials).toBe(true);
    const removed = await call('delete', `${path}/credentials`).expect(200);
    expect((removed.body as EnvironmentView).hasCredentials).toBe(false);
  });

  maybe('archives a connection and blocks changes until restored', async () => {
    const path = `${connections}/${connection.id}`;
    const env = `${path}/environments/${environment.id}`;
    await call('delete', path).expect(200);
    await call('delete', path).expect(200);
    await call('patch', env).send({ name: 'Nope' }).expect(409);
    await call('patch', path).send({ status: 'ACTIVE' }).expect(200);
    await call('delete', env).expect(200);
    await call('delete', env).expect(404);
  });

  maybe('audits successful changes without secrets', async () => {
    const logs = await ds.getRepository(AuditLog).find();
    const count = (type: string, action: string) =>
      logs.filter((l) => l.entityType === type && String(l.action) === action)
        .length;
    expect(count('ApplicationConnection', 'CREATE')).toBe(1);
    expect(count('ApplicationConnection', 'DELETE')).toBe(1);
    expect(count('Environment', 'CREATE')).toBe(2);
    expect(count('Environment', 'DELETE')).toBe(1);
    expect(
      logs.filter((l) => l.safeMetadata?.productionEnabled === true),
    ).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain('Very-Secret-1');
  });
});
