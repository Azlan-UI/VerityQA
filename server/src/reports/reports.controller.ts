import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CompareRunsQueryDto,
  ReportHistoryQueryDto,
  ReportQueryDto,
} from './dto/report.dto';
import { performanceRunToCsv, testRunToCsv, testsToCsv } from './report-files';
import { ReportsService } from './reports.service';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

const csvFile = (content: string, name: string) =>
  new StreamableFile(Buffer.from(content, 'utf8'), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${name}.csv"`,
  });

// JwtAuthGuard is global; the service checks project ownership.
@Controller()
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('reports/overview')
  findOverview(@CurrentUser() user: AuthUser) {
    return this.service.findOverview(user);
  }

  @Get('projects/:projectId/reports/summary')
  summarize(
    @Id('projectId') projectId: string,
    @Query() { environmentId }: ReportQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.summarize(projectId, environmentId, user);
  }

  @Get('projects/:projectId/reports/history')
  findHistory(
    @Id('projectId') projectId: string,
    @Query() { environmentId, limit }: ReportHistoryQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findHistory(projectId, environmentId, limit, user);
  }

  @Get('projects/:projectId/reports/test-run-comparison')
  compareTestRuns(
    @Id('projectId') projectId: string,
    @Query() ids: CompareRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.compareTestRuns(projectId, ids, user);
  }

  @Get('projects/:projectId/reports/performance-comparison')
  comparePerformanceRuns(
    @Id('projectId') projectId: string,
    @Query() ids: CompareRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.comparePerformanceRuns(projectId, ids, user);
  }

  @Get('projects/:projectId/reports/tests.csv')
  async exportTests(
    @Id('projectId') projectId: string,
    @Query() { environmentId }: ReportQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { tests, environment } = await this.service.findTests(
      projectId,
      environmentId,
      user,
    );
    return csvFile(testsToCsv(tests, environment), 'tests');
  }

  @Get('test-runs/:id/results.csv')
  async exportTestRun(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    const { run, results } = await this.service.findTestRun(id, user);
    return csvFile(testRunToCsv(run, results), 'test-run');
  }

  @Get('performance-runs/:id/results.csv')
  async exportPerformanceRun(
    @Id('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const run = await this.service.findPerformanceRun(id, user);
    return csvFile(performanceRunToCsv(run), 'performance-run');
  }
}
