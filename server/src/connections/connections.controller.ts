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
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ConnectionsService } from './connections.service';
import {
  CreateConnectionDto,
  ListConnectionsQueryDto,
  UpdateConnectionDto,
} from './dto/connection.dto';
import {
  CreateEnvironmentDto,
  SetCredentialsDto,
  UpdateEnvironmentDto,
} from './dto/environment.dto';

const Id = (name: string) => Param(name, new ParseUUIDPipe());

// JwtAuthGuard is global; the service checks project ownership.
@Controller('projects/:projectId/connections')
export class ConnectionsController {
  constructor(private readonly service: ConnectionsService) {}

  @Get()
  findAll(
    @Id('projectId') projectId: string,
    @Query() query: ListConnectionsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findAll(projectId, query, user);
  }

  @Post()
  create(
    @Id('projectId') projectId: string,
    @Body() dto: CreateConnectionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.create(projectId, dto, user);
  }

  @Get(':connectionId')
  findOne(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findOne(projectId, connectionId, user);
  }

  @Patch(':connectionId')
  update(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Body() dto: UpdateConnectionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(projectId, connectionId, dto, user);
  }

  @Delete(':connectionId')
  archive(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.archive(projectId, connectionId, user);
  }

  @Post(':connectionId/environments')
  createEnvironment(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Body() dto: CreateEnvironmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.createEnvironment(projectId, connectionId, dto, user);
  }

  @Patch(':connectionId/environments/:environmentId')
  updateEnvironment(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Id('environmentId') environmentId: string,
    @Body() dto: UpdateEnvironmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.updateEnvironment(
      projectId,
      connectionId,
      environmentId,
      dto,
      user,
    );
  }

  @Delete(':connectionId/environments/:environmentId')
  removeEnvironment(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Id('environmentId') environmentId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.removeEnvironment(
      projectId,
      connectionId,
      environmentId,
      user,
    );
  }

  @Post(':connectionId/environments/:environmentId/verification')
  @HttpCode(200)
  verifyOwnership(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Id('environmentId') environmentId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.verifyOwnership(
      projectId,
      connectionId,
      environmentId,
      user,
    );
  }

  @Put(':connectionId/environments/:environmentId/credentials')
  setCredentials(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Id('environmentId') environmentId: string,
    @Body() dto: SetCredentialsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.setCredentials(
      projectId,
      connectionId,
      environmentId,
      dto,
      user,
    );
  }

  @Delete(':connectionId/environments/:environmentId/credentials')
  removeCredentials(
    @Id('projectId') projectId: string,
    @Id('connectionId') connectionId: string,
    @Id('environmentId') environmentId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.setCredentials(
      projectId,
      connectionId,
      environmentId,
      null,
      user,
    );
  }
}
