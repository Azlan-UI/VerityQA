import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { BaseEntity } from './base.entity';
import { ConnectionKind, ConnectionStatus } from './connection.enums';
import { Environment } from './environment.entity';
import { Project } from './project.entity';

/** Names are unique per project, ignoring case (see the migration). */
@Entity({ name: 'application_connections' })
export class ApplicationConnection extends BaseEntity {
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({
    type: 'enum',
    enum: ConnectionKind,
    enumName: 'connection_kind_enum',
  })
  kind!: ConnectionKind;

  /** Exact lower-case hostnames VerityQA may contact for this connection. */
  @Column({ type: 'text', array: true, name: 'allowed_hosts' })
  allowedHosts!: string[];

  @Column({
    type: 'enum',
    enum: ConnectionStatus,
    enumName: 'connection_status_enum',
    default: ConnectionStatus.ACTIVE,
  })
  status!: ConnectionStatus;

  /** When the user confirmed they are authorized to test this target. */
  @Column({ type: 'timestamptz', name: 'authorization_confirmed_at' })
  authorizationConfirmedAt!: Date;

  @OneToMany(() => Environment, (environment) => environment.connection)
  environments!: Environment[];
}
