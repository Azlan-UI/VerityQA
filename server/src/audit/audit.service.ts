import { Injectable } from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { AuditLog } from '../database/entities/audit-log.entity';
import { AuditAction } from '../database/entities/audit-action.enum';
import { SENSITIVE_KEY_PATTERN } from '../common/sensitive-keys';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';

export interface AuditWrite {
  actorId: string;
  projectId?: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  safeMetadata?: Record<string, unknown> | null;
}

export interface PaginatedAuditLogs {
  items: AuditLog[];
  total: number;
  page: number;
  limit: number;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
  ) {}

  sanitizeMetadata(
    value: Record<string, unknown> | null | undefined,
  ): Record<string, unknown> | null {
    if (!value || typeof value !== 'object') return null;
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const nested = this.sanitizeMetadata(raw as Record<string, unknown>);
        if (nested && Object.keys(nested).length > 0) out[key] = nested;
        continue;
      }
      if (Array.isArray(raw)) {
        out[key] = raw.map((item): unknown =>
          item && typeof item === 'object' && !Array.isArray(item)
            ? this.sanitizeMetadata(item as Record<string, unknown>)
            : (item as unknown),
        );
        continue;
      }
      out[key] = raw;
    }
    return out;
  }

  async record(manager: EntityManager, entry: AuditWrite): Promise<AuditLog> {
    const repo = manager.getRepository(AuditLog);
    const log = repo.create({
      actorId: entry.actorId,
      projectId: entry.projectId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      safeMetadata: this.sanitizeMetadata(entry.safeMetadata),
    });
    return repo.save(log);
  }

  async findAll(query: ListAuditLogsQueryDto): Promise<PaginatedAuditLogs> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = this.auditLogs
      .createQueryBuilder('audit')
      .leftJoin('audit.actor', 'actor')
      .addSelect(['actor.id', 'actor.name', 'actor.email'])
      .leftJoin('audit.project', 'project')
      .addSelect(['project.id', 'project.name']);

    if (query.actorId)
      qb.andWhere('audit.actorId = :actorId', { actorId: query.actorId });
    if (query.action)
      qb.andWhere('audit.action = :action', { action: query.action });
    if (query.entityType)
      qb.andWhere('audit.entityType = :entityType', {
        entityType: query.entityType,
      });
    if (query.from)
      qb.andWhere('audit.createdAt >= :from', { from: new Date(query.from) });
    if (query.to)
      qb.andWhere('audit.createdAt <= :to', { to: new Date(query.to) });

    qb.orderBy('audit.createdAt', 'DESC')
      .addOrderBy('audit.id')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }
}
