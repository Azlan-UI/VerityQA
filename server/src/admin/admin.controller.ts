import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../database/entities/user-role.enum';
import { AuditService, PaginatedAuditLogs } from '../audit/audit.service';
import { ListAuditLogsQueryDto } from '../audit/dto/list-audit-logs-query.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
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
