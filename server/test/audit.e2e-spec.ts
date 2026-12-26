import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';
import { User } from '../src/database/entities/user.entity';
import { UserRole } from '../src/database/entities/user-role.enum';
import { UserStatus } from '../src/database/entities/user-status.enum';
import { AuditLog } from '../src/database/entities/audit-log.entity';
import { AuditAction } from '../src/database/entities/audit-action.enum';
import { AuditService } from '../src/audit/audit.service';

interface AuthBody {
  accessToken: string;
  user: { id: string; email: string };
}
interface ProjectBody {
  id: string;
  name: string;
  status: string;
}
interface PaginatedAudit {
  items: AuditLog[];
  total: number;
  page: number;
  limit: number;
}

describe('Audit (e2e)', () => {
  let app: INestApplication<App>;
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const suffix = Date.now();
  const dev = {
    email: `audit-dev-${suffix}@ex.com`,
    password: 'Gaslight-221b',
  };
  const dev2 = {
    email: `audit-dev2-${suffix}@ex.com`,
    password: 'Gaslight-221b',
  };
  const admin = {
    email: `audit-admin-${suffix}@ex.com`,
    password: 'Gaslight-221b',
  };
  let devToken = '';
  let dev2Token = '';
  let adminToken = '';
  let devUserId = '';

  beforeAll(async () => {
    if (!hasDb) return;
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
    const users = ds.getRepository(User);
    await users.save(
      users.create({
        name: 'AuditAdmin',
        email: admin.email,
        passwordHash: await bcrypt.hash(admin.password, 10),
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    );

    const reg = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Dev', email, password: dev.password })
        .expect(201);
      return res.body as AuthBody;
    };
    const a = await reg(dev.email);
    devToken = a.accessToken;
    devUserId = a.user.id;
    dev2Token = (await reg(dev2.email)).accessToken;
    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send(admin)
      .expect(200);
    adminToken = (adminLogin.body as AuthBody).accessToken;
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    if (app) await app.close();
  });
  const maybe = hasDb ? it : it.skip;
  const server = () => app.getHttpServer();
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function auditCount(
    where: Partial<Pick<AuditLog, 'entityId' | 'action'>>,
  ) {
    return ds.getRepository(AuditLog).count({ where });
  }

  maybe('authorized create produces audit record', async () => {
    const res = await request(server())
      .post('/api/projects')
      .set(auth(devToken))
      .send({ name: 'Audit Create' })
      .expect(201);
    const project = res.body as ProjectBody;
    const logs = await ds.getRepository(AuditLog).find({
      where: { entityId: project.id, action: AuditAction.CREATE },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].actorId).toBe(devUserId);
    expect(logs[0].entityType).toBe('Project');
    expect(logs[0].projectId).toBe(project.id);
  });

  maybe('authorized update produces audit record', async () => {
    const created = await request(server())
      .post('/api/projects')
      .set(auth(devToken))
      .send({ name: 'Audit Update' })
      .expect(201);
    const project = created.body as ProjectBody;
    await request(server())
      .patch(`/api/projects/${project.id}`)
      .set(auth(devToken))
      .send({ name: 'Audit Updated' })
      .expect(200);
    const logs = await ds.getRepository(AuditLog).find({
      where: { entityId: project.id, action: AuditAction.UPDATE },
    });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].actorId).toBe(devUserId);
  });

  maybe('authorized archive/delete produces audit record', async () => {
    const created = await request(server())
      .post('/api/projects')
      .set(auth(devToken))
      .send({ name: 'Audit Delete' })
      .expect(201);
    const project = created.body as ProjectBody;
    await request(server())
      .delete(`/api/projects/${project.id}`)
      .set(auth(devToken))
      .expect(200);
    const logs = await ds.getRepository(AuditLog).find({
      where: { entityId: project.id, action: AuditAction.DELETE },
    });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].actorId).toBe(devUserId);
    expect(logs[0].safeMetadata).toMatchObject({ archived: true });
  });

  maybe(
    'unauthorized change is rejected and creates no success audit entry',
    async () => {
      const created = await request(server())
        .post('/api/projects')
        .set(auth(devToken))
        .send({ name: 'Audit NoLeak' })
        .expect(201);
      const project = created.body as ProjectBody;
      const beforeUpdate = await auditCount({
        entityId: project.id,
        action: AuditAction.UPDATE,
      });
      const beforeDelete = await auditCount({
        entityId: project.id,
        action: AuditAction.DELETE,
      });

      await request(server())
        .patch(`/api/projects/${project.id}`)
        .set(auth(dev2Token))
        .send({ name: 'Nope' })
        .expect(404);
      await request(server())
        .delete(`/api/projects/${project.id}`)
        .set(auth(dev2Token))
        .expect(404);

      const afterUpdate = await auditCount({
        entityId: project.id,
        action: AuditAction.UPDATE,
      });
      const afterDelete = await auditCount({
        entityId: project.id,
        action: AuditAction.DELETE,
      });
      expect(afterUpdate).toBe(beforeUpdate);
      expect(afterDelete).toBe(beforeDelete);
    },
  );

  maybe('DEVELOPER cannot access admin audit endpoint', async () => {
    await request(server())
      .get('/api/admin/audit-logs')
      .set(auth(devToken))
      .expect(403);
  });

  maybe(
    'ADMIN can access audit records with filters and pagination',
    async () => {
      const res = await request(server())
        .get(
          `/api/admin/audit-logs?actorId=${devUserId}&action=CREATE&entityType=Project&page=1&limit=10`,
        )
        .set(auth(adminToken))
        .expect(200);
      const body = res.body as PaginatedAudit;
      expect(body.page).toBe(1);
      expect(body.limit).toBe(10);
      expect(body.total).toBeGreaterThanOrEqual(1);
      expect(
        body.items.every(
          (l) =>
            l.actorId === devUserId &&
            l.action === AuditAction.CREATE &&
            l.entityType === 'Project',
        ),
      ).toBe(true);
    },
  );

  maybe('sensitive properties are not written to audit metadata', async () => {
    const auditService = app.get(AuditService);
    const project = await request(server())
      .post('/api/projects')
      .set(auth(devToken))
      .send({ name: 'Audit Sanitize' })
      .expect(201);
    const projectId = (project.body as ProjectBody).id;
    const log = await auditService.record(ds.manager, {
      actorId: devUserId,
      projectId,
      action: AuditAction.UPDATE,
      entityType: 'Project',
      entityId: projectId,
      safeMetadata: {
        name: 'ok',
        password: 'secret',
        passwordHash: 'hash',
        token: 'jwt',
        refreshToken: 'r',
        apiKey: 'k',
        authorization: 'Bearer x',
        cookie: 'c=1',
        nested: { secret: 'x', keep: 'y' },
      },
    });
    const stored = await ds
      .getRepository(AuditLog)
      .findOneByOrFail({ id: log.id });
    expect(stored.safeMetadata).toMatchObject({
      name: 'ok',
      nested: { keep: 'y' },
    });
    expect(JSON.stringify(stored.safeMetadata)).not.toMatch(
      /password|token|secret|apiKey|authorization|cookie/i,
    );
  });
});
