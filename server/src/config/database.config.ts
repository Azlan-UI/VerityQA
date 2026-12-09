import { registerAs } from '@nestjs/config';

export interface DatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl: boolean;
  synchronize: boolean;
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

export default registerAs('database', (): DatabaseConfig => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isTest = nodeEnv === 'test';

  return {
    host:
      process.env.DATABASE_HOST ??
      process.env.DB_HOST ??
      process.env.POSTGRES_HOST ??
      'localhost',
    port: parsePort(
      process.env.DATABASE_PORT ??
        process.env.DB_PORT ??
        process.env.POSTGRES_PORT,
      5432,
    ),
    username:
      process.env.DATABASE_USERNAME ??
      process.env.DB_USERNAME ??
      process.env.POSTGRES_USER ??
      'verityqa',
    password:
      process.env.DATABASE_PASSWORD ??
      process.env.DB_PASSWORD ??
      process.env.POSTGRES_PASSWORD ??
      '',
    database:
      process.env.DATABASE_NAME ??
      process.env.DB_NAME ??
      process.env.POSTGRES_DB ??
      (isTest ? 'verityqa_test' : 'verityqa'),
    ssl: parseBoolean(process.env.DATABASE_SSL ?? process.env.DB_SSL, false),
    synchronize: false,
    logging: parseBoolean(
      process.env.DATABASE_LOGGING ?? process.env.DB_LOGGING,
      nodeEnv === 'development',
    ),
  };
});
