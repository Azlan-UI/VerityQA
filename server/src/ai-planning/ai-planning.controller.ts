import {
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
import { AiPlanningService } from './ai-planning.service';
import { ListPlanningRunsQueryDto } from './dto/planning.dto';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller()
export class AiPlanningController {
  constructor(private readonly service: AiPlanningService) {}

  @Get('ai/status')
  status() {
    return this.service.status();
  }

  @Post('projects/:projectId/requirements/:requirementId/planning-runs')
  @HttpCode(202)
  start(
    @Id('projectId') projectId: string,
    @Id('requirementId') requirementId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.start(projectId, requirementId, user);
  }

  @Post('projects/:projectId/requirements/:requirementId/template-test-cases')
  createFromTemplates(
    @Id('projectId') projectId: string,
    @Id('requirementId') requirementId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.createFromTemplates(projectId, requirementId, user);
  }

  @Get('projects/:projectId/planning-runs')
  findRuns(
    @Id('projectId') projectId: string,
    @Query() query: ListPlanningRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findRuns(projectId, query, user);
  }

  @Get('projects/:projectId/planning-runs/:runId')
  findRun(
    @Id('projectId') projectId: string,
    @Id('runId') runId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findRun(projectId, runId, user);
  }

  @Post('projects/:projectId/planning-runs/:runId/cancel')
  @HttpCode(200)
  cancel(
    @Id('projectId') projectId: string,
    @Id('runId') runId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.cancel(projectId, runId, user);
  }
}
