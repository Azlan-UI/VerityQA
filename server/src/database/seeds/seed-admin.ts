import { Logger } from '@nestjs/common';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { createDataSourceForCli } from '../data-source';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.enum';
import { UserStatus } from '../entities/user-status.enum';
import * as bcrypt from 'bcrypt';

const logger = new Logger('AdminSeed');

function loadEnvFiles(): void {
  const cwd = process.cwd();
  for (const file of [join(cwd, '.env'), join(cwd, '..', '.env')]) {
    if (existsSync(file)) loadEnv({ path: file, override: false });
  }
}

async function hashPassword(password: string): Promise<string> {
  const rounds = Number(process.env.ADMIN_SEED_BCRYPT_ROUNDS ?? 12);
  return bcrypt.hash(password, Number.isFinite(rounds) ? rounds : 12);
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

  const ds = dataSource ?? createDataSourceForCli();
  const ownConnection = !dataSource;
  if (!ds.isInitialized) await ds.initialize();
  try {
    const repo = ds.getRepository(User);
    const existing = await repo.findOne({ where: { email } });
    if (existing) {
      logger.log(`Admin seed skipped: user already exists (${email}).`);
      return;
    }
    const admin = repo.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });
    await repo.save(admin);
    logger.log(`Admin seed created (${email}).`);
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
