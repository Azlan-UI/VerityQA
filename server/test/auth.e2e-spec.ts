import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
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
  tokenType: string;
  expiresIn: string;
  user: {
    id: string;
    email: string;
    role: string;
    name: string;
    passwordHash?: string;
  };
}
interface MsgBody {
  message: string;
}
interface MeBody {
  email: string;
  passwordHash?: string;
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );

  const suffix = Date.now();
  const devEmail = `dev${suffix}@example.com`;
  const adminEmail = `admin${suffix}@example.com`;
  const password = 'Gaslight-221b';

  beforeAll(async () => {
    if (!hasDb) return;
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);

    const repo = dataSource.getRepository(User);
    await repo.save(
      repo.create({
        name: 'Admin User',
        email: adminEmail,
        passwordHash: await bcrypt.hash(password, 10),
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    );
  });

  afterAll(async () => {
    await resetTestDatabase(dataSource);
    if (app) await app.close();
  });

  const maybe = hasDb ? it : it.skip;
  const server = () => app.getHttpServer();

  maybe('registers developer', async () => {
    const res = await request(server())
      .post('/api/auth/register')
      .send({ name: 'Dev', email: devEmail, password })
      .expect(201);
    const body = res.body as AuthBody;
    expect(body.accessToken).toBeDefined();
    expect(body.user.email).toBe(devEmail);
    expect(body.user.role).toBe('DEVELOPER');
    expect(body.user.passwordHash).toBeUndefined();
  });

  maybe('rejects duplicate email', async () => {
    await request(server())
      .post('/api/auth/register')
      .send({ name: 'Dev2', email: devEmail, password })
      .expect(409);
  });

  maybe('rejects invalid registration dto', async () => {
    await request(server())
      .post('/api/auth/register')
      .send({ name: '', email: 'bad', password: 'short' })
      .expect(400);
  });

  maybe.each([
    ['a common password', { password: 'Password123!' }, 'easy to guess'],
    ['the name in the password', { password: 'Moriarty-221b' }, 'your name'],
    ['a name without letters', { name: '221 12' }, 'letters'],
  ])('rejects %s', async (_, change, reason) => {
    const res = await request(server())
      .post('/api/auth/register')
      .send({
        name: 'James Moriarty',
        email: 'refused@example.com',
        password,
        ...change,
      })
      .expect(400);
    expect(JSON.stringify(res.body)).toContain(reason);
  });

  maybe('logs in valid user', async () => {
    const res = await request(server())
      .post('/api/auth/login')
      .send({ email: devEmail, password })
      .expect(200);
    const body = res.body as AuthBody;
    expect(body.accessToken).toBeDefined();
    expect(body.user.role).toBe('DEVELOPER');
  });

  maybe('rejects incorrect password', async () => {
    await request(server())
      .post('/api/auth/login')
      .send({ email: devEmail, password: 'Wrong123!' })
      .expect(401);
  });

  maybe('rejects missing JWT on protected route', async () => {
    await request(server()).get('/api/users/me').expect(401);
  });

  maybe('rejects invalid JWT', async () => {
    await request(server())
      .get('/api/users/me')
      .set('Authorization', 'Bearer invalid.token.here')
      .expect(401);
  });

  maybe('rejects expired JWT', async () => {
    const jwt = app.get(JwtService);
    const expired = await jwt.signAsync(
      {
        sub: '00000000-0000-0000-0000-000000000001',
        email: 'x@x.com',
        role: 'DEVELOPER',
      },
      { expiresIn: -10 },
    );
    await request(server())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${expired}`)
      .expect(401);
  });

  maybe('returns current user profile', async () => {
    const login = await request(server())
      .post('/api/auth/login')
      .send({ email: devEmail, password })
      .expect(200);
    const token = (login.body as AuthBody).accessToken;
    const res = await request(server())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const body = res.body as MeBody;
    expect(body.email).toBe(devEmail);
    expect(body.passwordHash).toBeUndefined();
  });

  maybe('blocks developer from admin route and allows admin', async () => {
    const devLogin = await request(server())
      .post('/api/auth/login')
      .send({ email: devEmail, password })
      .expect(200);
    await request(server())
      .get('/api/admin/ping')
      .set('Authorization', `Bearer ${(devLogin.body as AuthBody).accessToken}`)
      .expect(403);

    const adminLogin = await request(server())
      .post('/api/auth/login')
      .send({ email: adminEmail, password })
      .expect(200);
    await request(server())
      .get('/api/admin/ping')
      .set(
        'Authorization',
        `Bearer ${(adminLogin.body as AuthBody).accessToken}`,
      )
      .expect(200)
      .expect({ ok: true, scope: 'admin' });
  });

  maybe('logout returns stateless message', async () => {
    const res = await request(server()).post('/api/auth/logout').expect(200);
    expect((res.body as MsgBody).message).toMatch(/discard/i);
  });
});
