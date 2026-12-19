import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { ApplicationConnection } from './application-connection.entity';
import { BaseEntity } from './base.entity';
import {
  EnvironmentStatus,
  EnvironmentType,
  VerificationStatus,
} from './environment.enums';

@Entity({ name: 'environments' })
export class Environment extends BaseEntity {
  /** Always the connection's project; enforced by a composite foreign key. */
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @Column({ type: 'uuid', name: 'connection_id' })
  connectionId!: string;

  @ManyToOne(
    () => ApplicationConnection,
    (connection) => connection.environments,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({ name: 'connection_id' })
  connection!: ApplicationConnection;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({
    type: 'enum',
    enum: EnvironmentType,
    enumName: 'environment_type_enum',
  })
  type!: EnvironmentType;

  @Column({ type: 'varchar', length: 2048, name: 'base_url' })
  baseUrl!: string;

  /** Non-secret settings only. */
  @Column({ type: 'jsonb', name: 'config_json', default: () => "'{}'::jsonb" })
  configJson!: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: EnvironmentStatus,
    enumName: 'environment_status_enum',
  })
  status!: EnvironmentStatus;

  @Column({
    type: 'enum',
    enum: VerificationStatus,
    enumName: 'verification_status_enum',
    name: 'verification_status',
    default: VerificationStatus.UNVERIFIED,
  })
  verificationStatus!: VerificationStatus;

  @Column({ type: 'timestamptz', name: 'verified_at', nullable: true })
  verifiedAt!: Date | null;

  /** What the owner puts in a file on the target to prove control of it. */
  @Column({
    type: 'varchar',
    length: 32,
    name: 'verification_token',
    default: () => `replace(gen_random_uuid()::text, '-', '')`,
  })
  verificationToken!: string;

  /** AES-256-GCM ciphertext of the test account; never selected by default. */
  @Column({
    type: 'text',
    name: 'credentials_encrypted',
    nullable: true,
    select: false,
  })
  credentialsEncrypted?: string | null;
}
