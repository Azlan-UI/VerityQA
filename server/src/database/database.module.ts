import {
  Global,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import databaseConfig from '../config/database.config';
import {
  assertSafeDatabaseConfig,
  createDataSourceOptionsFromConfigService,
  redactDatabaseTarget,
  type DatabaseConnectionConfig,
} from './data-source';

@Global()
@Module({
  imports: [ConfigModule.forFeature(databaseConfig)],
  providers: [
    {
      provide: DataSource,
      inject: [ConfigService],
      useFactory: async (configService: ConfigService): Promise<DataSource> => {
        const db = configService.get<DatabaseConnectionConfig>('database');
        if (db) {
          assertSafeDatabaseConfig(db, process.env.NODE_ENV);
        }
        const options = createDataSourceOptionsFromConfigService(configService);
        const dataSource = new DataSource(options);
        const target = redactDatabaseTarget({
          host: 'host' in options ? String(options.host) : 'unknown',
          port: 'port' in options ? Number(options.port) : 0,
          database:
            'database' in options ? String(options.database) : 'unknown',
        });
        try {
          await dataSource.initialize();
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          Logger.error(
            `Database connection failed (${target}): ${message}. Application will continue; database-dependent features are unavailable until connection is restored.`,
            undefined,
            DatabaseModule.name,
          );
        }
        return dataSource;
      },
    },
  ],
  exports: [DataSource],
})
export class DatabaseModule
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(DatabaseModule.name);

  constructor(private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    if (this.dataSource.isInitialized) {
      this.logConnection();
    } else {
      this.logger.warn(
        `Database is not initialized (${this.safeTarget()}). /api/health/db will report not ready.`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }

  private safeTarget(): string {
    const opts = this.dataSource.options;
    return redactDatabaseTarget({
      host: 'host' in opts ? String(opts.host) : 'unknown',
      port: 'port' in opts ? Number(opts.port) : 0,
      database: 'database' in opts ? String(opts.database) : 'unknown',
    });
  }

  private logConnection(): void {
    this.logger.log(`Database connected (${this.safeTarget()})`);
  }
}
