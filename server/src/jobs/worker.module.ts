import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { DiscoveryWorkerModule } from '../discovery/discovery-worker.module';
import { AiAnalysisWorkerModule } from '../ai-analysis/ai-analysis-worker.module';
import { AiPlanningWorkerModule } from '../ai-planning/ai-planning-worker.module';
import { PerformanceWorkerModule } from '../performance/performance-worker.module';
import { TestRunsWorkerModule } from '../test-runs/test-runs-worker.module';
import { JobsModule } from './jobs.module';

/** Background jobs. Has no HTTP server and no API secrets of its own. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    DatabaseModule,
    JobsModule.forRoot(),
    DiscoveryWorkerModule,
    AiPlanningWorkerModule,
    TestRunsWorkerModule,
    PerformanceWorkerModule,
    AiAnalysisWorkerModule,
  ],
})
export class WorkerModule {}
