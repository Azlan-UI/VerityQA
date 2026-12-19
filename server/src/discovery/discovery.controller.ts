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
import { DiscoveryService } from './discovery.service';
import {
  ListDiscoveredPagesQueryDto,
  ListDiscoveryRunsQueryDto,
  StartDiscoveryDto,
} from './dto/discovery.dto';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller('projects/:projectId')
export class DiscoveryController {
  constructor(private readonly service: DiscoveryService) {}

  @Post('discovery-runs')
  @HttpCode(202)
  start(
    @Id('projectId') projectId: string,
    @Body() dto: StartDiscoveryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.start(projectId, dto, user);
  }

  @Get('discovery-runs')
  findRuns(
    @Id('projectId') projectId: string,
    @Query() query: ListDiscoveryRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findRuns(projectId, query, user);
  }

  @Get('discovery-runs/:runId')
  findRun(
    @Id('projectId') projectId: string,
    @Id('runId') runId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findRun(projectId, runId, user);
  }

  @Post('discovery-runs/:runId/cancel')
  @HttpCode(200)
  cancel(
    @Id('projectId') projectId: string,
    @Id('runId') runId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.cancel(projectId, runId, user);
  }

  @Get('discovered-pages')
  findPages(
    @Id('projectId') projectId: string,
    @Query() query: ListDiscoveredPagesQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findPages(projectId, query, user);
  }

  @Get('discovered-pages/:pageId')
  findPage(
    @Id('projectId') projectId: string,
    @Id('pageId') pageId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findPage(projectId, pageId, user);
  }
}
