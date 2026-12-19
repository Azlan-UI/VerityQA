import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EvidenceKind } from '../database/entities/test-run.enums';
import { ListTestRunsQueryDto, StartTestRunDto } from './dto/test-run.dto';
import { TestRunsService } from './test-runs.service';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

const FILE_NAMES: Record<EvidenceKind, string> = {
  [EvidenceKind.SCREENSHOT]: 'screenshot.png',
  [EvidenceKind.TRACE]: 'trace.zip',
  [EvidenceKind.LOG]: 'log.txt',
  [EvidenceKind.METRICS]: 'metrics.json.gz',
};

// JwtAuthGuard is global; the service checks project ownership.
@Controller()
export class TestRunsController {
  constructor(private readonly service: TestRunsService) {}

  @Post('projects/:projectId/test-runs')
  @HttpCode(202)
  start(
    @Id('projectId') projectId: string,
    @Body() dto: StartTestRunDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.start(projectId, dto, user);
  }

  @Get('projects/:projectId/test-runs')
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListTestRunsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Get('test-runs/:id')
  findOne(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findOne(id, user);
  }

  @Get('test-runs/:id/results')
  findResults(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.findResults(id, user);
  }

  @Post('test-runs/:id/cancel')
  @HttpCode(200)
  cancel(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, user);
  }

  @Post('test-results/:id/analysis')
  @HttpCode(202)
  requestAnalysis(@Id('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.requestAnalysis(id, user);
  }

  @Get('evidence/:id')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async openEvidence(
    @Id('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<StreamableFile> {
    const { artifact, content } = await this.service.openEvidence(id, user);
    return new StreamableFile(content, {
      type: artifact.contentType,
      length: artifact.sizeBytes,
      disposition: `attachment; filename="${FILE_NAMES[artifact.kind]}"`,
    });
  }
}
