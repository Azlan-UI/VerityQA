import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { AuditModule } from '../audit/audit.module';
import { ConnectionsModule } from '../connections/connections.module';
import { TestResult } from '../database/entities/test-result.entity';
import { TestRun } from '../database/entities/test-run.entity';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaModule } from '../ollama/ollama.module';
import { ProjectsModule } from '../projects/projects.module';
import { TestRunsController } from './test-runs.controller';
import { TestRunsService } from './test-runs.service';

/** The API half of test runs: it queues them and reads results. */
@Module({
  imports: [
    TypeOrmModule.forFeature([TestResult, TestRun]),
    JobsModule.forTestRuns(),
    JobsModule.forAnalysis(),
    ArtifactsModule,
    AuditModule,
    ConnectionsModule,
    OllamaModule,
    ProjectsModule,
  ],
  controllers: [TestRunsController],
  providers: [TestRunsService],
})
export class TestRunsModule {}
