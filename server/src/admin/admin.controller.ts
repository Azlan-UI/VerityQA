import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../database/entities/user-role.enum';
import { AuditService, PaginatedAuditLogs } from '../audit/audit.service';
import { ListAuditLogsQueryDto } from '../audit/dto/list-audit-logs-query.dto';

// JwtAuthGuard and RolesGuard are global (APP_GUARD); @Roles restricts access.
@Controller('admin')
export class AdminController {
  constructor(private readonly auditService: AuditService) {}

  @Get('ping')
  @Roles(UserRole.ADMIN)
  ping(): { ok: true; scope: 'admin' } {
    return { ok: true, scope: 'admin' };
  }

  @Get('audit-logs')
  @Roles(UserRole.ADMIN)
  listAuditLogs(
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<PaginatedAuditLogs> {
    return this.auditService.findAll(query);
  }
}
