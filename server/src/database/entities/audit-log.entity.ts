import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { AuditAction } from './audit-action.enum';
import { User } from './user.entity';
import { Project } from './project.entity';

@Entity({ name: 'audit_logs' })
export class AuditLog extends BaseEntity {
  @Index('IDX_audit_logs_actor_id')
  @Column({ type: 'uuid', name: 'actor_id', nullable: true })
  actorId!: string | null;

  /** Null when the account was deleted. */
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actor_id' })
  actor!: User | null;

  @Index('IDX_audit_logs_project_id')
  @Column({ type: 'uuid', name: 'project_id', nullable: true })
  projectId?: string | null;

  @ManyToOne(() => Project, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'project_id' })
  project?: Project | null;

  @Column({ type: 'enum', enum: AuditAction, enumName: 'audit_action_enum' })
  action!: AuditAction;

  @Index('IDX_audit_logs_entity_type')
  @Column({ type: 'varchar', length: 64, name: 'entity_type' })
  entityType!: string;

  @Index('IDX_audit_logs_entity_id')
  @Column({ type: 'uuid', name: 'entity_id' })
  entityId!: string;

  @Column({ type: 'jsonb', name: 'safe_metadata', nullable: true })
  safeMetadata?: Record<string, unknown> | null;
}
