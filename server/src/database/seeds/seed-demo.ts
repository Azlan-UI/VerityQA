import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { createDataSourceForCli } from '../data-source';
import { UserRole } from '../entities/user-role.enum';
import { seedAccount } from './seed-account';

const logger = new Logger('DemoSeed');

export const DEMO_ACCOUNTS = [
  {
    name: 'Demo Developer',
    email: 'developer@demo.verityqa.test',
    role: UserRole.DEVELOPER,
  },
  {
    name: 'Demo Administrator',
    email: 'admin@demo.verityqa.test',
    role: UserRole.ADMIN,
  },
];

/** Creates one account per role. Both get the password in DEMO_PASSWORD. */
export async function seedDemoAccounts(dataSource: DataSource): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo accounts must not exist in production');
  }
  const password = process.env.DEMO_PASSWORD ?? '';
  if (!/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(password)) {
    throw new Error(
      'Set DEMO_PASSWORD in .env: at least 8 characters with a letter and a number',
    );
  }
  for (const account of DEMO_ACCOUNTS) {
    const created = await seedAccount(dataSource, { ...account, password });
    logger.log(
      created
        ? `Created ${account.email} (${account.role})`
        : `${account.email} already exists; its password was not changed`,
    );
  }
}

async function main(): Promise<void> {
  const dataSource = createDataSourceForCli();
  await dataSource.initialize();
  try {
    await seedDemoAccounts(dataSource);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    logger.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
