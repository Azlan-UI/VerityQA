import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiAnalysisModule } from '../ai-analysis/ai-analysis.module';
import { AuditModule } from '../audit/audit.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { ConnectionsModule } from '../connections/connections.module';
import { PerformanceRun } from '../database/entities/performance-run.entity';
import { JobsModule } from '../jobs/jobs.module';
import { ProjectsModule } from '../projects/projects.module';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';

/** The API half of performance runs: it queues them and reads results. */
@Module({
  imports: [
    TypeOrmModule.forFeature([PerformanceRun]),
    JobsModule.forPerformance(),
    AiAnalysisModule,
    AuditModule,
    ConnectionsModule,
    ProjectsModule,
    TargetSafetyModule,
  ],
  controllers: [PerformanceController],
  providers: [PerformanceService],
})
export class PerformanceModule {}
