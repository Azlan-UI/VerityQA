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
import { AuditService, PaginatedAuditLogs } from '../audit/audit.service';
import { ListAuditLogsQueryDto } from '../audit/dto/list-audit-logs-query.dto';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../database/entities/user-role.enum';
import { ListProjectsQueryDto } from '../projects/dto/list-projects-query.dto';
import { AdminAccountsService } from './admin-accounts.service';
import { ProjectsService } from '../projects/projects.service';
import { AdminSystemService } from './admin-system.service';
import {
  DisableUsersDto,
  ListUsersQueryDto,
  UpdateProjectStatusDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

// JwtAuthGuard and RolesGuard are global (APP_GUARD); @Roles restricts access.
@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(
    private readonly accounts: AdminAccountsService,
    private readonly projects: ProjectsService,
    private readonly system: AdminSystemService,
    private readonly auditService: AuditService,
  ) {}

  @Get('ping')
  ping(): { ok: true; scope: 'admin' } {
    return { ok: true, scope: 'admin' };
  }

  @Get('summary')
  summarize() {
    return this.system.summarize();
  }

  @Get('system')
  checkSystem() {
    return this.system.check();
  }

  @Get('users')
  findUsers(@Query() query: ListUsersQueryDto) {
    return this.accounts.findUsers(query);
  }

  @Patch('users/:id/status')
  setUserStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() { status }: UpdateUserStatusDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.accounts.setUserStatus(id, status, admin);
  }

  @Post('users/disable')
  @HttpCode(200)
  disableUsers(
    @Body() { role }: DisableUsersDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.accounts.disableUsers(role, admin);
  }

  @Delete('users/:id')
  deleteUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.accounts.deleteUser(id, admin);
  }

  @Get('projects')
  findProjects(@Query() query: ListProjectsQueryDto) {
    return this.accounts.findProjects(query);
  }

  @Patch('projects/:id/status')
  setProjectStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() { status }: UpdateProjectStatusDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.projects.setStatus(id, status, admin);
  }

  @Get('audit-logs')
  listAuditLogs(
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<PaginatedAuditLogs> {
    return this.auditService.findAll(query);
  }
}
