import { registerAs } from '@nestjs/config';

/**
 * Single source of truth for PostgreSQL connection settings.
 *
 * Used by the Nest ConfigModule (`registerAs('database')`) and by the
 * TypeORM CLI/seed data source in `database/data-source.ts`. Keep this file
 * free of side effects so it can be imported anywhere.
 */
export interface DatabaseConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl: boolean;
  synchronize: false;
  logging: boolean;
}

/** @deprecated Use DatabaseConnectionConfig. */
export type DatabaseConfig = DatabaseConnectionConfig;

function parsePort(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return fallback;
  }
  return parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return fallback;
}

export function resolveDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConnectionConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isTest = nodeEnv === 'test';

  return {
    host: env.DATABASE_HOST ?? env.DB_HOST ?? env.POSTGRES_HOST ?? 'localhost',
    port: parsePort(
      env.DATABASE_PORT ?? env.DB_PORT ?? env.POSTGRES_PORT,
      5432,
    ),
    username:
      env.DATABASE_USERNAME ??
      env.DB_USERNAME ??
      env.POSTGRES_USER ??
      'verityqa',
    password:
      env.DATABASE_PASSWORD ?? env.DB_PASSWORD ?? env.POSTGRES_PASSWORD ?? '',
    database:
      env.DATABASE_NAME ??
      env.DB_NAME ??
      env.POSTGRES_DB ??
      (isTest ? 'verityqa_test' : 'verityqa'),
    ssl: parseBoolean(env.DATABASE_SSL ?? env.DB_SSL, false),
    synchronize: false,
    logging: parseBoolean(
      env.DATABASE_LOGGING ?? env.DB_LOGGING,
      nodeEnv === 'development',
    ),
  };
}

export default registerAs('database', (): DatabaseConnectionConfig =>
  resolveDatabaseConfig(process.env),
);
