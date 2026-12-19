import * as bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { createDataSourceForCli } from '../src/database/data-source';
import { User } from '../src/database/entities/user.entity';
import { seedAdmin } from '../src/database/seeds/seed-admin';
import {
  DEMO_ACCOUNTS,
  seedDemoAccounts,
} from '../src/database/seeds/seed-demo';
import { resetTestDatabase } from './utils/reset-test-db';

describe('Seeds (e2e)', () => {
  let ds: DataSource;
  const hasDb = !!(
    process.env.DATABASE_PASSWORD ||
    process.env.DB_PASSWORD ||
    process.env.POSTGRES_PASSWORD
  );
  const maybe = hasDb ? it : it.skip;
  const before = { ...process.env };

  beforeAll(async () => {
    if (!hasDb) return;
    ds = createDataSourceForCli();
    await ds.initialize();
  });

  afterEach(async () => {
    process.env = { ...before };
    if (ds)
      await ds.getRepository(User).createQueryBuilder().delete().execute();
  });

  afterAll(async () => {
    if (!ds) return;
    await resetTestDatabase(ds);
    await ds.destroy();
  });

  maybe('creates one demo account per role, once', async () => {
    process.env.DEMO_PASSWORD = 'First-pass-1';
    await seedDemoAccounts(ds);
    process.env.DEMO_PASSWORD = 'Second-pass-2';
    await seedDemoAccounts(ds);

    const users = await ds
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .getMany();
    expect(users.map(({ email, role }) => `${email} ${role}`).sort()).toEqual(
      DEMO_ACCOUNTS.map(({ email, role }) => `${email} ${role}`).sort(),
    );
    for (const { passwordHash } of users) {
      expect(await bcrypt.compare('First-pass-1', passwordHash)).toBe(true);
    }
  });

  maybe('refuses a weak password and production', async () => {
    process.env.DEMO_PASSWORD = 'short';
    await expect(seedDemoAccounts(ds)).rejects.toThrow('DEMO_PASSWORD');
    process.env.DEMO_PASSWORD = 'First-pass-1';
    process.env.NODE_ENV = 'production';
    await expect(seedDemoAccounts(ds)).rejects.toThrow('production');
    expect(await ds.getRepository(User).count()).toBe(0);
  });

  maybe('creates the administrator from the environment, once', async () => {
    process.env.ADMIN_SEED_EMAIL = ' Boss@Example.com ';
    process.env.ADMIN_SEED_PASSWORD = 'First-pass-1';
    await seedAdmin(ds);
    await seedAdmin(ds);
    const users = await ds.getRepository(User).find();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      email: 'boss@example.com',
      role: 'ADMIN',
      status: 'ACTIVE',
    });
  });
});
