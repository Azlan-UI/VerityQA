import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';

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

export function buildDataSourceOptions(
  config: DatabaseConnectionConfig,
): DataSourceOptions {
  const isTs = __filename.endsWith('.ts');
  const root = process.cwd();
  return {
    type: 'postgres',
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    ssl: config.ssl ? { rejectUnauthorized: false } : false,
    synchronize: false,
    logging: config.logging,
    entities: [join(root, isTs ? 'src/**/*.entity.ts' : 'dist/**/*.entity.js')],
    migrations: [
      join(
        root,
        isTs ? 'src/database/migrations/*.ts' : 'dist/database/migrations/*.js',
      ),
    ],
    migrationsTableName: 'typeorm_migrations',
    migrationsRun: false,
  };
}

export function createDataSourceOptionsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): DataSourceOptions {
  return buildDataSourceOptions(resolveDatabaseConfig(env));
}

export function createDataSourceOptionsFromConfigService(
  configService: ConfigService,
): DataSourceOptions {
  const db = configService.get<DatabaseConnectionConfig>('database');
  if (db) {
    return buildDataSourceOptions(db);
  }
  return createDataSourceOptionsFromEnv(process.env);
}

export function redactDatabaseTarget(
  config: Pick<DatabaseConnectionConfig, 'host' | 'port' | 'database'>,
): string {
  return `host=${config.host} port=${config.port} database=${config.database}`;
}

export function assertSafeDatabaseConfig(
  config: DatabaseConnectionConfig,
  nodeEnv = process.env.NODE_ENV ?? 'development',
): void {
  if (config.synchronize) {
    throw new Error('TypeORM synchronize must remain false. Use migrations.');
  }
  if (nodeEnv === 'production' && !config.password) {
    throw new Error(
      `Database password must be configured in production (${redactDatabaseTarget(config)}).`,
    );
  }
}

export function createDataSourceForCli(): DataSource {
  const cwd = process.cwd();
  const envFiles = [join(cwd, '.env'), join(cwd, '..', '.env')];
  for (const file of envFiles) {
    if (existsSync(file)) {
      loadEnv({ path: file, override: false });
    }
  }
  const config = resolveDatabaseConfig(process.env);
  assertSafeDatabaseConfig(config, process.env.NODE_ENV);
  return new DataSource(createDataSourceOptionsFromEnv(process.env));
}

const AppDataSource = createDataSourceForCli();

export default AppDataSource;

export const dataSourceLogger = new Logger('Database');
