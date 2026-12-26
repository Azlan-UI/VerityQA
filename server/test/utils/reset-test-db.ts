import { DataSource } from 'typeorm';
import { resolveDatabaseConfig } from '../../src/config/database.config';

/**
 * Removes every row the e2e suites create. Runs only in NODE_ENV=test and
 * only when connected to the configured test database, so it can never
 * touch development or production data.
 */
export async function resetTestDatabase(
  dataSource?: DataSource,
): Promise<void> {
  if (!dataSource?.isInitialized) return;
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetTestDatabase may only run with NODE_ENV=test');
  }
  const expected = resolveDatabaseConfig(process.env).database;
  const connected = (dataSource.options as { database?: string }).database;
  if (connected !== expected) {
    throw new Error(
      `Refusing to reset "${connected}": it is not the test database "${expected}".`,
    );
  }
  await dataSource.query(
    'TRUNCATE TABLE "audit_logs", "projects", "users", "pending_registrations" RESTART IDENTITY CASCADE',
  );
}
