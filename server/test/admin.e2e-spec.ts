import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Worker } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppModule } from '../src/app.module';
import type {
  AccountView,
  AdminProjectView,
} from '../src/admin/admin-accounts.service';
import type {
  AdminSummary,
  SystemStatus,
} from '../src/admin/admin-system.service';
import { HostResolver } from '../src/common/target-safety/host-resolver';
import type { PaginatedAuditLogs } from '../src/audit/audit.service';
import { DiscoveryRun } from '../src/database/entities/discovery-run.entity';
import { PerformanceRun } from '../src/database/entities/performance-run.entity';
import { PlanningRun } from '../src/database/entities/planning-run.entity';
import { TestRun } from '../src/database/entities/test-run.entity';
import { User } from '../src/database/entities/user.entity';
import { UserRole } from '../src/database/entities/user-role.enum';
import { UserStatus } from '../src/database/entities/user-status.enum';
import type { Paginated } from '../src/discovery/discovery.service';
import { redisConnection } from '../src/jobs/jobs.module';
import { ANALYSIS_QUEUE } from '../src/jobs/queues';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

jest.setTimeout(60_000);

const PASSWORD = 'Gaslight-221b';

describe('Administration (e2e)', () => {
  let app: INestApplication<App>;
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const suffix = Date.now();
  const emailOf = (name: string) => `${name}-${suffix}@ex.com`;
  let admin = '';
  let adminId = '';
  let dev = '';
  let devId = '';

  const http = () => request(app.getHttpServer());
  const call = async <T>(
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    { as = admin, body, status = 200 }: CallOptions = {},
  ): Promise<T> => {
    const res = await http()
      [method](`/api${path}`)
      .set({ Authorization: `Bearer ${as}` })
      .send(body)
      .expect(status);
    return res.body as T;
  };
  interface CallOptions {
    as?: string;
    body?: object;
    status?: number;
  }
  const login = async (email: string, status = 200) => {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(status);
    return (res.body as { accessToken: string }).accessToken;
  };
  const setStatus = (id: string, value: string, status = 200) =>
    call<AccountView & { message: string }>(
      'patch',
      `/admin/users/${id}/status`,
      {
        body: { status: value },
        status,
      },
    );
  const readAudit = (query: string) =>
    call<PaginatedAuditLogs>('get', `/admin/audit-logs?${query}`);

  /** A project of the developer with one active run of every kind. */
  const addBusyProject = async (name: string) => {
    const post = (path: string, body: object, status = 201) =>
      call<{ id: string }>('post', path, { as: dev, body, status });
    const { id: projectId } = await post('/projects', { name });
    const base = `/projects/${projectId}`;
    const { id: connectionId } = await post(`${base}/connections`, {
      name: 'Shop',
      kind: 'BOTH',
      allowedHosts: ['shop.example.com'],
      authorizationConfirmed: true,
    });
    const { id: environmentId } = await post(
      `${base}/connections/${connectionId}/environments`,
      { name: 'Staging', type: 'STAGING', baseUrl: 'http://shop.example.com' },
    );
    const { id: requirementId } = await post(`${base}/requirements`, {
      description: 'Check the cart.',
      modules: ['Shopping Cart'],
      testTypes: ['API'],
    });
    const shared = { projectId, createdById: devId, status: 'RUNNING' };
    const target = {
      connectionId,
      environmentId,
      baseUrl: 'http://shop.example.com',
    };
    const save = (entity: EntityTarget<ObjectLiteral>, values: object) =>
      ds.getRepository(entity).save({ ...shared, ...values });
    await save(DiscoveryRun, { ...target, startPaths: ['/'], limitsJson: {} });
    await save(PlanningRun, { requirementId, configJson: { model: 'm' } });
    await save(TestRun, {
      ...target,
      scopeJson: {},
      configJson: {},
      totalTests: 1,
    });
    await save(PerformanceRun, { ...target, type: 'LOAD', configJson: {} });
    return { projectId, base, connectionId, environmentId };
  };
  const readRunStatuses = async (projectId: string) => {
    const statuses: string[] = [];
    for (const entity of [DiscoveryRun, PlanningRun, TestRun, PerformanceRun]) {
      const runs = await ds
        .getRepository<{ projectId: string; status: string }>(entity)
        .findBy({ projectId });
      statuses.push(...runs.map(({ status }) => status));
    }
    return statuses;
  };
  const CANCELLED = Array<string>(4).fill('CANCELLED');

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
    const addUser = async (name: string, role: UserRole) => {
      const { id } = await ds.getRepository(User).save({
        name,
        email: emailOf(name),
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        status: UserStatus.ACTIVE,
      });
      return id;
    };
    adminId = await addUser('boss', UserRole.ADMIN);
    devId = await addUser('dev_one', UserRole.DEVELOPER);
    await addUser('devXone', UserRole.DEVELOPER);
    admin = await login(emailOf('boss'));
    dev = await login(emailOf('dev_one'));
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    await app?.close();
  });

  maybe('is closed to developers and guests', async () => {
    for (const path of [
      'summary',
      'system',
      'users',
      'projects',
      'audit-logs',
    ]) {
      await call('get', `/admin/${path}`, { as: dev, status: 403 });
      await http().get(`/api/admin/${path}`).expect(401);
    }
    await call('patch', `/admin/users/${devId}/status`, {
      as: dev,
      body: { status: 'DISABLED' },
      status: 403,
    });
    const { total } = await readAudit('entityType=User');
    expect(total).toBe(0);
  });

  maybe('lists and filters accounts without their passwords', async () => {
    const list = (query: string) =>
      call<Paginated<AccountView>>('get', `/admin/users?${query}`);
    const all = await list('');
    expect(all.total).toBe(3);
    expect(JSON.stringify(all)).not.toMatch(/password|\$2[aby]\$/i);
    expect((await list('role=ADMIN')).items).toMatchObject([{ id: adminId }]);
    // The underscore is not a wildcard.
    expect((await list('search=DEV_one')).items).toMatchObject([{ id: devId }]);
    expect((await list('status=DISABLED')).total).toBe(0);
    await call('get', '/admin/users?limit=101', { status: 400 });
  });

  maybe('disables an account, ends its work and lets it back in', async () => {
    const { projectId } = await addBusyProject('Busy');
    expect(await setStatus(devId, 'DISABLED')).toMatchObject({
      id: devId,
      status: 'DISABLED',
      projectCount: 1,
    });
    expect(await readRunStatuses(projectId)).toEqual(CANCELLED);
    // The open session and a new sign-in are both refused.
    await call('get', '/projects', { as: dev, status: 401 });
    await login(emailOf('dev_one'), 401);

    // Doing it again changes nothing and writes no second record.
    await setStatus(devId, 'DISABLED');
    const { items } = await readAudit('entityType=User');
    expect(items).toMatchObject([
      {
        entityId: devId,
        action: 'UPDATE',
        safeMetadata: { status: 'DISABLED', previousStatus: 'ACTIVE' },
        actor: { id: adminId, name: 'boss', email: emailOf('boss') },
      },
    ]);
    expect(JSON.stringify(items)).not.toContain('passwordHash');

    await setStatus(devId, 'ACTIVE');
    dev = await login(emailOf('dev_one'));
  });

  maybe('does not let administrators lock themselves out', async () => {
    const { message } = await setStatus(adminId, 'DISABLED', 409);
    expect(message).toContain('your own');
    await setStatus(devId, 'GONE', 400);
    await setStatus('not-an-id', 'DISABLED', 400);
    await setStatus('00000000-0000-4000-8000-000000000000', 'DISABLED', 404);
  });

  maybe(
    'archives a project for good until an administrator restores it',
    async () => {
      const { projectId, base, connectionId, environmentId } =
        await addBusyProject('Abusive');
      await call('delete', base);
      expect(await readRunStatuses(projectId)).toEqual(CANCELLED);

      const restore = { body: { status: 'ACTIVE' } };
      const refused = await call<{ message: string }>('patch', base, {
        ...restore,
        as: dev,
        status: 403,
      });
      expect(refused.message).toContain('Only an administrator');
      // Archiving it again as the owner must not remove the lock.
      await call('delete', base, { as: dev });
      await call('patch', base, { ...restore, as: dev, status: 403 });
      // Nothing new can start, whoever asks.
      const target = { connectionId, environmentId };
      for (const as of [dev, admin]) {
        await call('post', `${base}/discovery-runs`, {
          as,
          body: { ...target, startPaths: ['/'] },
          status: 409,
        });
        const { message } = await call<{ message: string }>(
          'post',
          `${base}/test-runs`,
          { as, body: target, status: 409 },
        );
        expect(message).toContain('archived');
      }

      await call('patch', base, restore);
      const found = await call<Paginated<AdminProjectView>>(
        'get',
        `/admin/projects?search=${emailOf('dev_one')}&status=ACTIVE`,
      );
      expect(found.items).toContainEqual(
        expect.objectContaining({
          id: projectId,
          archivedByAdmin: false,
          owner: {
            id: devId,
            name: 'dev_one',
            email: emailOf('dev_one'),
            status: 'ACTIVE',
          },
        }),
      );
    },
  );

  maybe('lets owners restore what they archived themselves', async () => {
    const { projectId, base } = await addBusyProject('Own');
    await call('delete', base, { as: dev });
    expect(await readRunStatuses(projectId)).toEqual(CANCELLED);
    // An administrator's edit that repeats the status does not lock it.
    await call('patch', base, {
      body: { description: 'Checked', status: 'ARCHIVED' },
    });
    await call('patch', base, { as: dev, body: { status: 'ACTIVE' } });
  });

  maybe('counts accounts, projects and runs', async () => {
    const summary = await call<AdminSummary>('get', '/admin/summary');
    expect(summary.users).toEqual({ active: 3, disabled: 0 });
    expect(summary.projects).toEqual({ active: 3, archived: 0 });
    expect(summary.runs.map(({ kind }) => kind)).toEqual([
      'DISCOVERY',
      'PLANNING',
      'TEST',
      'PERFORMANCE',
    ]);
    for (const { total, active, problemsLastDay } of summary.runs) {
      expect({ total, active, problemsLastDay }).toEqual({
        total: 3,
        active: 0,
        problemsLastDay: 0,
      });
    }
  });

  maybe('shows whether the services and the worker are running', async () => {
    const before = await call<SystemStatus>('get', '/admin/system');
    expect(before).toMatchObject({
      database: { ready: true },
      redis: { ready: true },
      worker: { ready: false },
    });
    expect(typeof before.ai.ready).toBe('boolean');
    expect(before.queues).toHaveLength(5);

    const config = app.get(ConfigService);
    const worker = new Worker(ANALYSIS_QUEUE, () => Promise.resolve(), {
      connection: redisConnection(config),
      prefix: `verityqa-${config.get('NODE_ENV') ?? 'development'}`,
    });
    try {
      await worker.waitUntilReady();
      const { queues } = await call<SystemStatus>('get', '/admin/system');
      const withWorker = queues.filter(({ hasWorker }) => hasWorker);
      expect(withWorker.map(({ name }) => name)).toEqual([ANALYSIS_QUEUE]);
    } finally {
      await worker.close();
    }
  });
});
