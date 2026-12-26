import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import {
  GOOGLE_KEYS,
  GoogleIdentityService,
} from '../src/auth/google-identity.service';
import { PendingRegistration } from '../src/database/entities/pending-registration.entity';
import { User } from '../src/database/entities/user.entity';
import { UserRole } from '../src/database/entities/user-role.enum';
import { UserStatus } from '../src/database/entities/user-status.enum';
import { MailService } from '../src/mail/mail.service';
import { configureApp } from '../src/setup-app';
import { resetTestDatabase } from './utils/reset-test-db';

const CLIENT_ID = 'verityqa-test.apps.googleusercontent.com';
const PASSWORD = 'Gaslight-221b';
const NONCE = 'n'.repeat(32);

interface Session {
  accessToken: string;
  user: { id: string; email: string; role: string };
}

describe('Confirmed sign-up and Google (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let keys: Awaited<ReturnType<typeof generateKeyPair>>;
  const mails: { to: string; subject: string; text: string }[] = [];
  const mail = {
    isEnabled: true,
    sendLater: (to: string, subject: string, text: string) =>
      void mails.push({ to, subject, text }),
  };

  beforeAll(async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    process.env.SIGN_IN_LIMIT_PER_MINUTE = '0';
    keys = await generateKeyPair('RS256');
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GOOGLE_KEYS)
      .useValue(() => keys.publicKey)
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
  });

  afterAll(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.SIGN_IN_LIMIT_PER_MINUTE;
    await resetTestDatabase(db);
    await app?.close();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/auth/${path}`).send(body);
  const me = (token: string) =>
    request(app.getHttpServer())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
  const newEmail = (domain = 'example.com') => `p${randomUUID()}@${domain}`;
  const signUp = async (email: string) => {
    const res = await post('register', {
      name: 'Person',
      email,
      password: PASSWORD,
    }).expect(202);
    expect(res.headers['set-cookie']).toBeUndefined();
    return res.body as { registrationId: string; message: string };
  };
  const lastCode = () => /\d{6}/.exec(mails.at(-1)?.text ?? '')?.[0] ?? '';
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
  const addUser = (values: Partial<User>) =>
    db.getRepository(User).save(
      db.getRepository(User).create({
        name: 'Known Person',
        role: UserRole.DEVELOPER,
        ...values,
      }),
    );

  describe('sign-up', () => {
    it('creates the account only with the code from the message', async () => {
      const email = newEmail();
      const { registrationId } = await signUp(email);
      const code = lastCode();
      expect(mails.at(-1)?.to).toBe(email);
      expect(await db.getRepository(User).existsBy({ email })).toBe(false);
      await post('login', { email, password: PASSWORD }).expect(401);
      await post('register/confirm', {
        registrationId,
        code: wrong(code),
      }).expect(400);

      const res = await post('register/confirm', {
        registrationId,
        code,
      }).expect(201);
      const { accessToken, user } = res.body as Session;
      expect(user).toMatchObject({ email, role: 'DEVELOPER' });
      await me(accessToken).expect(200);
      await post('login', { email, password: PASSWORD }).expect(200);
      // The code works once.
      await post('register/confirm', { registrationId, code }).expect(400);
    });

    it('answers the same if the address has an account, and tells its owner', async () => {
      const email = newEmail();
      await addUser({ email, passwordHash: await bcrypt.hash(PASSWORD, 4) });
      const taken = await signUp(email);
      expect(mails.at(-1)).toMatchObject({
        to: email,
        subject: 'You already have a VerityQA account',
      });
      const free = await signUp(newEmail());
      expect(taken.message).toBe(free.message);
      expect(Object.keys(taken)).toEqual(Object.keys(free));

      const guess = (id: string) =>
        post('register/confirm', {
          registrationId: id,
          code: wrong(lastCode()),
        });
      const [a, b] = [
        await guess(taken.registrationId),
        await guess(free.registrationId),
      ];
      expect([a.status, a.body]).toEqual([b.status, b.body]);
    });

    it('stops guessing after five codes, even in parallel', async () => {
      const { registrationId } = await signUp(newEmail());
      const code = lastCode();
      await Promise.all(
        Array.from({ length: 8 }, () =>
          post('register/confirm', { registrationId, code: wrong(code) }),
        ),
      );
      await post('register/confirm', { registrationId, code }).expect(400);
    });

    it('refuses an expired code', async () => {
      const { registrationId } = await signUp(newEmail());
      await db
        .getRepository(PendingRegistration)
        .update(registrationId, { expiresAt: new Date(Date.now() - 1000) });
      await post('register/confirm', {
        registrationId,
        code: lastCode(),
      }).expect(400);
    });

    it('sends at most five messages an hour to one address', async () => {
      const email = newEmail();
      for (let i = 0; i < 7; i++) await signUp(email);
      expect(mails.filter(({ to }) => to === email)).toHaveLength(5);
    });
  });

  describe('Google', () => {
    const token = (claims: JWTPayload = {}, key = keys.privateKey) =>
      new SignJWT({
        sub: randomUUID(),
        email: newEmail('gmail.com'),
        email_verified: true,
        name: 'Google Person',
        nonce: NONCE,
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        ...claims,
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuedAt(claims.iat)
        .setExpirationTime(claims.exp ?? '1h')
        .sign(key);
    const google = (credential: string, nonce = NONCE) =>
      post('google', { credential, nonce });

    it('creates one account and finds it again after the address changed', async () => {
      const sub = randomUUID();
      const first = await google(await token({ sub })).expect(200);
      expect(String(first.headers['set-cookie'])).toContain('HttpOnly');
      const second = await google(await token({ sub })).expect(200);
      expect((second.body as Session).user).toEqual(
        (first.body as Session).user,
      );
      expect(JSON.stringify(first.body)).not.toContain(sub);
      const { email } = (first.body as Session).user;
      await post('login', { email, password: PASSWORD }).expect(401);
    });

    it('refuses what Google did not state about this site', async () => {
      const other = await generateKeyPair('RS256');
      const now = Math.floor(Date.now() / 1000);
      for (const credential of [
        await token({}, other.privateKey),
        await token({ aud: 'another-site.apps.googleusercontent.com' }),
        await token({ iss: 'https://evil.example' }),
        await token({ iat: now - 7200, exp: now - 3600 }),
        await token({ iat: now - 1800 }),
        await token({ email_verified: false }),
      ]) {
        await google(credential).expect(401);
      }
      await google(await token(), 'x'.repeat(32)).expect(401);
    });

    it('takes an unconfirmed account away from whoever made it', async () => {
      const email = newEmail('gmail.com');
      const { id } = await addUser({
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      });
      const intruder = await post('login', { email, password: PASSWORD });
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const owner = await google(await token({ email })).expect(200);
      expect((owner.body as Session).user.id).toBe(id);
      await me((owner.body as Session).accessToken).expect(200);
      await me((intruder.body as Session).accessToken).expect(401);
      await post('login', { email, password: PASSWORD }).expect(401);
    });

    it('keeps the password of a confirmed account', async () => {
      const email = newEmail('gmail.com');
      await addUser({
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        emailVerifiedAt: new Date(),
      });
      await google(await token({ email })).expect(200);
      await post('login', { email, password: PASSWORD }).expect(200);
      // Another Google account with the same address gets nothing.
      await google(await token({ email })).expect(409);
    });

    it('links no account by an address that Google does not run', async () => {
      const email = newEmail();
      await addUser({ email, passwordHash: await bcrypt.hash(PASSWORD, 4) });
      await google(await token({ email })).expect(409);
      await google(await token({ email, hd: 'example.com' })).expect(200);
    });

    it('keeps a disabled account out', async () => {
      const email = newEmail('gmail.com');
      await addUser({
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        status: UserStatus.DISABLED,
      });
      await google(await token({ email })).expect(401);
    });

    it('tells the page whether it is set up', async () => {
      const options = () =>
        request(app.getHttpServer()).get('/api/auth/options').expect(200);
      expect((await options()).body).toEqual({ googleClientId: CLIENT_ID });
      const service = app.get<{ clientId: string | null }>(
        GoogleIdentityService,
      );
      service.clientId = null;
      expect((await options()).body).toEqual({ googleClientId: null });
      await google(await token()).expect(404);
      service.clientId = CLIENT_ID;
    });
  });
});
