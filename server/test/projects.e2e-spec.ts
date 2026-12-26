import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';
import { User } from '../src/database/entities/user.entity';
import { UserRole } from '../src/database/entities/user-role.enum';
import { UserStatus } from '../src/database/entities/user-status.enum';
import * as bcrypt from 'bcrypt';
import type { App } from 'supertest/types';

interface AuthBody {
  accessToken: string;
  user: { id: string; email: string };
}
interface ProjectBody {
  id: string;
  name: string;
  status: string;
  ownerId: string;
  description?: string | null;
}
interface Paginated {
  items: ProjectBody[];
  total: number;
  page: number;
  limit: number;
}

describe('Projects (e2e)', () => {
  let app: INestApplication<App>;
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const suffix = Date.now();
  const devA = { email: `deva${suffix}@ex.com`, password: 'Gaslight-221b' };
  const devB = { email: `devb${suffix}@ex.com`, password: 'Gaslight-221b' };
  const admin = { email: `adminp${suffix}@ex.com`, password: 'Gaslight-221b' };
  let tokenA = '',
    tokenB = '',
    tokenAdmin = '',
    projectId = '';

  beforeAll(async () => {
    if (!hasDb) return;
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    ds = app.get(DataSource);
    const repo = ds.getRepository(User);
    await repo.save(
      repo.create({
        name: 'AdminP',
        email: admin.email,
        passwordHash: await bcrypt.hash(admin.password, 10),
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    );

    const reg = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'Dev', email, password: devA.password })
        .expect(201);
      return (res.body as AuthBody).accessToken;
    };
    tokenA = await reg(devA.email);
    tokenB = await reg(devB.email);
    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send(admin)
      .expect(200);
    tokenAdmin = (adminLogin.body as AuthBody).accessToken;
  });

  afterAll(async () => {
    await resetTestDatabase(ds);
    if (app) await app.close();
  });
  const maybe = hasDb ? it : it.skip;
  const server = () => app.getHttpServer();
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  maybe('creates project', async () => {
    const res = await request(server())
      .post('/api/projects')
      .set(auth(tokenA))
      .send({ name: 'Proj A', description: 'desc' })
      .expect(201);
    const body = res.body as ProjectBody;
    projectId = body.id;
    expect(body.name).toBe('Proj A');
    expect(body.status).toBe('ACTIVE');
  });

  maybe('lists own projects with pagination/search/filter', async () => {
    await request(server())
      .post('/api/projects')
      .set(auth(tokenA))
      .send({ name: 'SearchMe', status: 'ACTIVE' })
      .expect(201);
    const res = await request(server())
      .get('/api/projects?search=SearchMe&status=ACTIVE&page=1&limit=10')
      .set(auth(tokenA))
      .expect(200);
    const body = res.body as Paginated;
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.items.some((p) => p.name === 'SearchMe')).toBe(true);
  });

  maybe('gets project by id', async () => {
    const res = await request(server())
      .get(`/api/projects/${projectId}`)
      .set(auth(tokenA))
      .expect(200);
    expect((res.body as ProjectBody).id).toBe(projectId);
  });

  maybe('updates project', async () => {
    const res = await request(server())
      .patch(`/api/projects/${projectId}`)
      .set(auth(tokenA))
      .send({ name: 'Proj A2', status: 'ARCHIVED' })
      .expect(200);
    expect((res.body as ProjectBody).name).toBe('Proj A2');
    expect((res.body as ProjectBody).status).toBe('ARCHIVED');
  });

  maybe('prevents cross-user access', async () => {
    await request(server())
      .get(`/api/projects/${projectId}`)
      .set(auth(tokenB))
      .expect(404);
    await request(server())
      .patch(`/api/projects/${projectId}`)
      .set(auth(tokenB))
      .send({ name: 'Nope' })
      .expect(404);
    await request(server())
      .delete(`/api/projects/${projectId}`)
      .set(auth(tokenB))
      .expect(404);
  });

  maybe('is closed to administrators who do not own it', async () => {
    const path = `/api/projects/${projectId}`;
    const as = auth(tokenAdmin);
    await request(server()).get(path).set(as).expect(404);
    await request(server())
      .patch(path)
      .set(as)
      .send({ name: 'Taken' })
      .expect(404);
    await request(server()).delete(path).set(as).expect(404);
    const list = await request(server()).get('/api/projects').set(as);
    expect(list.body).toMatchObject({ total: 0, items: [] });
  });

  maybe('rejects invalid id/dto', async () => {
    await request(server())
      .get('/api/projects/not-a-uuid')
      .set(auth(tokenA))
      .expect(400);
    await request(server())
      .post('/api/projects')
      .set(auth(tokenA))
      .send({ name: '' })
      .expect(400);
  });

  maybe('archives on delete', async () => {
    const res = await request(server())
      .delete(`/api/projects/${projectId}`)
      .set(auth(tokenA))
      .expect(200);
    expect((res.body as { message: string }).message).toMatch(/archived/i);
    const get = await request(server())
      .get(`/api/projects/${projectId}`)
      .set(auth(tokenA))
      .expect(200);
    expect((get.body as ProjectBody).status).toBe('ARCHIVED');
  });
});
