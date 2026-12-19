import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  ListPerformanceRunsQueryDto,
  StartPerformanceRunDto,
} from './dto/performance-run.dto';
import { PerformanceService } from './performance.service';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller()
export class PerformanceController {
  constructor(private readonly service: PerformanceService) {}

  @Post('projects/:projectId/performance-runs')
  @HttpCode(202)
  start(
    @Id('projectId') projectId: string,
    @Body() dto: StartPerformanceRunDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.start(projectId, dto, user);
  }

  @Get('projects/:projectId/performance-runs')
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListPerformanceRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Get('performance-runs/:id')
  findOne(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findOne(id, user);
  }

  @Get('performance-runs/:id/results')
  findResults(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findResults(id, user);
  }

  @Post('performance-runs/:id/cancel')
  @HttpCode(200)
  cancel(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, user);
  }

  @Post('performance-runs/:id/analysis')
  @HttpCode(202)
  requestAnalysis(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.requestAnalysis(id, user);
  }
}
