import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { PerformanceRun } from '../database/entities/performance-run.entity';
import { TestResult } from '../database/entities/test-result.entity';
import { TestRun } from '../database/entities/test-run.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ReportQueries } from './report-queries';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** Read-only: it counts what the other modules have stored. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApiEndpoint,
      PerformanceRun,
      TestResult,
      TestRun,
    ]),
    ProjectsModule,
  ],
  controllers: [ReportsController],
  providers: [ReportQueries, ReportsService],
})
export class ReportsModule {}
