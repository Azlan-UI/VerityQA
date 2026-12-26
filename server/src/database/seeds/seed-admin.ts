import { Logger } from '@nestjs/common';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { createDataSourceForCli } from '../data-source';
import { passwordProblem } from '../../auth/password-rules';
import { UserRole } from '../entities/user-role.enum';
import { seedAccount } from './seed-account';

const logger = new Logger('AdminSeed');

function loadEnvFiles(): void {
  const cwd = process.cwd();
  for (const file of [join(cwd, '.env'), join(cwd, '..', '.env')]) {
    if (existsSync(file)) loadEnv({ path: file, override: false });
  }
}

export async function seedAdmin(dataSource?: DataSource): Promise<void> {
  loadEnvFiles();
  const email = (process.env.ADMIN_SEED_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_SEED_PASSWORD ?? '';
  const name = (process.env.ADMIN_SEED_NAME ?? 'System Administrator').trim();

  if (!email || !password) {
    logger.warn(
      'ADMIN_SEED_EMAIL/ADMIN_SEED_PASSWORD not set; skipping controlled admin seed.',
    );
    return;
  }

  // The most powerful account gets the same rules as one that signs up.
  const problem = passwordProblem(password, { name, email });
  if (problem) throw new Error(`ADMIN_SEED_PASSWORD: ${problem}`);

  const ds = dataSource ?? createDataSourceForCli();
  const ownConnection = !dataSource;
  if (!ds.isInitialized) await ds.initialize();
  try {
    const created = await seedAccount(ds, {
      name,
      email,
      password,
      role: UserRole.ADMIN,
    });
    logger.log(
      created
        ? `Admin seed created (${email}).`
        : `Admin seed skipped: user already exists (${email}).`,
    );
  } finally {
    if (ownConnection && ds.isInitialized) await ds.destroy();
  }
}

if (require.main === module) {
  seedAdmin().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`Admin seed failed: ${msg}`);
    process.exitCode = 1;
  });
}
