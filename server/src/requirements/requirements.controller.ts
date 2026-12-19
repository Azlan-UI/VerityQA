import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  CreateRequirementDto,
  ListRequirementsQueryDto,
  UpdateRequirementDto,
} from './dto/requirement.dto';
import { RequirementsService } from './requirements.service';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller('projects/:projectId')
export class RequirementsController {
  constructor(private readonly service: RequirementsService) {}

  @Get('modules')
  findModules(
    @Id('projectId') projectId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findModules(projectId, user);
  }

  @Post('requirements')
  create(
    @Id('projectId') projectId: string,
    @Body() dto: CreateRequirementDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.create(projectId, dto, user);
  }

  @Get('requirements')
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListRequirementsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Get('requirements/:requirementId')
  findOne(
    @Id('projectId') projectId: string,
    @Id('requirementId') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findOne(projectId, id, user);
  }

  @Patch('requirements/:requirementId')
  update(
    @Id('projectId') projectId: string,
    @Id('requirementId') id: string,
    @Body() dto: UpdateRequirementDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(projectId, id, dto, user);
  }

  @Post('requirements/:requirementId/approve')
  @HttpCode(200)
  approve(
    @Id('projectId') projectId: string,
    @Id('requirementId') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.approve(projectId, id, user);
  }

  @Delete('requirements/:requirementId')
  archive(
    @Id('projectId') projectId: string,
    @Id('requirementId') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.archive(projectId, id, user);
  }
}
