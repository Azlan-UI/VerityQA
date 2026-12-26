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
  /** Connections of one process. All processes share PostgreSQL's limit. */
  poolSize: number;
  /** PostgreSQL stops a statement of the API or the worker after this time. */
  statementTimeoutMs: number;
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

function parsePositive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return fallback;
}

/** The parts of an address such as postgresql://user:password@host/database. */
function parseUrl(value: string | undefined) {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // The value holds a password, so the message must not show it.
    throw new Error('DATABASE_URL is not a valid address');
  }
  return {
    host: url.hostname,
    port: parsePort(url.port, 5432),
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: url.searchParams.get('sslmode') !== 'disable',
  };
}

export function resolveDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConnectionConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isTest = nodeEnv === 'test';
  const mainDatabase =
    env.DATABASE_NAME ?? env.DB_NAME ?? env.POSTGRES_DB ?? 'verityqa';
  const testDatabase =
    env.DATABASE_TEST_NAME ?? env.DB_TEST_NAME ?? 'verityqa_test';

  // Tests must never run against the development/production database: in
  // test mode only the *_TEST_NAME variables are used, and a test database
  // that equals the main database is rejected outright.
  if (isTest && testDatabase === mainDatabase) {
    throw new Error(
      `Refusing to run tests against the main database "${mainDatabase}". Set DATABASE_TEST_NAME to a separate database.`,
    );
  }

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
    database: isTest ? testDatabase : mainDatabase,
    ssl: parseBoolean(env.DATABASE_SSL ?? env.DB_SSL, false),
    synchronize: false,
    logging: parseBoolean(
      env.DATABASE_LOGGING ?? env.DB_LOGGING,
      nodeEnv === 'development',
    ),
    poolSize: parsePositive(env.DATABASE_POOL_SIZE, 10),
    statementTimeoutMs: parsePositive(
      env.DATABASE_STATEMENT_TIMEOUT_MS,
      15_000,
    ),
    // One value for a hosted database. Tests empty their database, so they
    // never use it.
    ...(isTest ? null : parseUrl(env.DATABASE_URL)),
  };
}

export default registerAs('database', (): DatabaseConnectionConfig =>
  resolveDatabaseConfig(process.env),
);
