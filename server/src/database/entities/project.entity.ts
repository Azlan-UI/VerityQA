import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { ProjectStatus } from './project-status.enum';
import { User } from './user.entity';

@Entity({ name: 'projects' })
export class Project extends BaseEntity {
  @Index('IDX_projects_name')
  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({
    type: 'enum',
    enum: ProjectStatus,
    enumName: 'project_status_enum',
    default: ProjectStatus.ACTIVE,
  })
  status: ProjectStatus = ProjectStatus.ACTIVE;

  /** Then only an administrator can restore it. */
  @Column({ type: 'boolean', name: 'archived_by_admin', default: false })
  archivedByAdmin: boolean = false;

  @Index('IDX_projects_owner_id')
  @Column({ type: 'uuid', name: 'owner_id' })
  ownerId!: string;

  @ManyToOne(() => User, (user) => user.projects, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'owner_id' })
  owner!: User;
}
