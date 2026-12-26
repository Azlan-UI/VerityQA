import {
  resolveDatabaseConfig,
  buildDataSourceOptions,
  assertSafeDatabaseConfig,
  redactDatabaseTarget,
} from './data-source';

describe('database config', () => {
  const baseEnv = {
    NODE_ENV: 'development',
    DATABASE_HOST: 'localhost',
    DATABASE_PORT: '5432',
    DATABASE_USERNAME: 'verityqa',
    DATABASE_PASSWORD: 'secret',
    DATABASE_NAME: 'verityqa',
  } as NodeJS.ProcessEnv;

  it('resolves development config from DATABASE_* env', () => {
    const cfg = resolveDatabaseConfig(baseEnv);
    expect(cfg.host).toBe('localhost');
    expect(cfg.port).toBe(5432);
    expect(cfg.username).toBe('verityqa');
    expect(cfg.database).toBe('verityqa');
    expect(cfg.synchronize).toBe(false);
  });

  it('supports legacy DB_* env names', () => {
    const cfg = resolveDatabaseConfig({
      NODE_ENV: 'development',
      DB_HOST: 'legacy-host',
      DB_PORT: '5433',
      DB_USERNAME: 'legacy-user',
      DB_PASSWORD: 'secret',
      DB_NAME: 'legacy_db',
    });
    expect(cfg.host).toBe('legacy-host');
    expect(cfg.port).toBe(5433);
    expect(cfg.database).toBe('legacy_db');
  });

  it('uses test database name in test env when DATABASE_NAME not set', () => {
    const cfg = resolveDatabaseConfig({
      NODE_ENV: 'test',
      DATABASE_PASSWORD: '',
    });
    expect(cfg.database).toBe('verityqa_test');
    expect(cfg.synchronize).toBe(false);
  });

  it('ignores the main database name in test env', () => {
    const cfg = resolveDatabaseConfig({
      NODE_ENV: 'test',
      DATABASE_NAME: 'verityqa',
      DB_NAME: 'verityqa',
      DATABASE_TEST_NAME: 'verityqa_e2e',
    });
    expect(cfg.database).toBe('verityqa_e2e');
  });

  it('accepts the legacy DB_TEST_NAME alias in test env', () => {
    const cfg = resolveDatabaseConfig({
      NODE_ENV: 'test',
      DB_NAME: 'verityqa',
      DB_TEST_NAME: 'legacy_test',
    });
    expect(cfg.database).toBe('legacy_test');
  });

  it('reads a hosted database from one address', () => {
    const url =
      'postgresql://owner:p%40ss@db.example.com/online?sslmode=require';
    expect(
      resolveDatabaseConfig({ ...baseEnv, DATABASE_URL: url }),
    ).toMatchObject({
      host: 'db.example.com',
      port: 5432,
      username: 'owner',
      password: 'p@ss',
      database: 'online',
      ssl: true,
    });
    // The tests empty their database.
    expect(
      resolveDatabaseConfig({ NODE_ENV: 'test', DATABASE_URL: url }),
    ).toMatchObject({ host: 'localhost', database: 'verityqa_test' });
  });

  it('does not show a wrong address, which holds a password', () => {
    expect(() =>
      resolveDatabaseConfig({ ...baseEnv, DATABASE_URL: 'secret@host' }),
    ).toThrow(/^DATABASE_URL is not a valid address$/);
  });

  it('refuses a test database that equals the main database', () => {
    expect(() =>
      resolveDatabaseConfig({
        NODE_ENV: 'test',
        DATABASE_NAME: 'shared',
        DATABASE_TEST_NAME: 'shared',
      }),
    ).toThrow(/Refusing to run tests/);
  });

  it('builds datasource options with migrations and entity discovery', () => {
    const cfg = resolveDatabaseConfig(baseEnv);
    const opts = buildDataSourceOptions(cfg);
    expect(opts.type).toBe('postgres');
    expect(opts.synchronize).toBe(false);
    expect(opts.migrationsTableName).toBe('typeorm_migrations');
    expect(Array.isArray(opts.entities)).toBe(true);
    expect(Array.isArray(opts.migrations)).toBe(true);
    expect(String((opts.entities as string[])[0])).toContain('entity');
    expect(String((opts.migrations as string[])[0])).toContain('migrations');
  });

  it('rejects synchronize=true', () => {
    expect(() =>
      assertSafeDatabaseConfig({
        ...resolveDatabaseConfig(baseEnv),
        synchronize: true as unknown as false,
      }),
    ).toThrow(/synchronize/);
  });

  it('redacts database target without password', () => {
    expect(
      redactDatabaseTarget({
        host: 'localhost',
        port: 5432,
        database: 'verityqa',
      }),
    ).toBe('host=localhost port=5432 database=verityqa');
  });
});
