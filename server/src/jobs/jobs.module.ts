import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ANALYSIS_QUEUE,
  DISCOVERY_QUEUE,
  PERFORMANCE_QUEUE,
  PLANNING_QUEUE,
  TEST_RUN_QUEUE,
} from './queues';

export const redisConnection = (config: ConfigService) => ({
  host: config.get<string>('REDIS_HOST') || 'localhost',
  port: Number(config.get('REDIS_PORT')) || 6379,
  password: config.get<string>('REDIS_PASSWORD') || undefined,
});

/** Redis connection and queues, shared by the API and the worker. */
@Module({})
export class JobsModule {
  static forRoot(): DynamicModule {
    return {
      module: JobsModule,
      imports: [
        BullModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            connection: redisConnection(config),
            // Keeps a development worker away from the tests' jobs.
            prefix: `verityqa-${config.get('NODE_ENV') ?? 'development'}`,
          }),
        }),
      ],
    };
  }

  static forPlanning(): DynamicModule {
    return BullModule.registerQueue({
      name: PLANNING_QUEUE,
      // The planner repeats a bad answer itself; anything else is reported.
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
  }

  static forTestRuns(): DynamicModule {
    return BullModule.registerQueue({
      name: TEST_RUN_QUEUE,
      defaultJobOptions: {
        // A second attempt continues after the tests that already ended.
        attempts: 2,
        backoff: { type: 'fixed', delay: 3000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
  }

  static forPerformance(): DynamicModule {
    return BullModule.registerQueue({
      name: PERFORMANCE_QUEUE,
      // One attempt: a load test must never be repeated by itself.
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
  }

  static forAnalysis(): DynamicModule {
    return BullModule.registerQueue({
      name: ANALYSIS_QUEUE,
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
  }

  static forDiscovery(): DynamicModule {
    return BullModule.registerQueue({
      name: DISCOVERY_QUEUE,
      defaultJobOptions: {
        // Only unexpected problems are retried, such as a crashed browser.
        attempts: 2,
        backoff: { type: 'fixed', delay: 3000 },
        // PostgreSQL keeps the history; Redis only holds waiting work.
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
  }
}
