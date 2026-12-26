import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { config as loadEnv } from 'dotenv';
import { existsSync } from 'fs';
import { join } from 'path';
import {
  resolveDatabaseConfig,
  type DatabaseConnectionConfig,
} from '../config/database.config';
import { QueryLogger } from './query-logger';

export { resolveDatabaseConfig, type DatabaseConnectionConfig };

export function buildDataSourceOptions(
  config: DatabaseConnectionConfig,
  statementTimeoutMs?: number,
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
    // Also checks the certificate: the connection may cross the internet.
    ssl: config.ssl,
    synchronize: false,
    logging: config.logging,
    logger: new QueryLogger(config.logging),
    entities: [join(root, isTs ? 'src/**/*.entity.ts' : 'dist/**/*.entity.js')],
    migrations: [
      join(
        root,
        isTs ? 'src/database/migrations/*.ts' : 'dist/database/migrations/*.js',
      ),
    ],
    migrationsTableName: 'typeorm_migrations',
    migrationsRun: false,
    poolSize: config.poolSize,
    extra: {
      connectionTimeoutMillis: 5000,
      statement_timeout: statementTimeoutMs,
    },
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
  const db =
    configService.get<DatabaseConnectionConfig>('database') ??
    resolveDatabaseConfig(process.env);
  // Only the running application is limited: a migration may take long.
  return buildDataSourceOptions(db, db.statementTimeoutMs);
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
