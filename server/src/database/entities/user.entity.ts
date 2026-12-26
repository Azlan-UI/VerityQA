import { Column, Entity, Index, OneToMany } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Project } from './project.entity';
import { UserRole } from './user-role.enum';
import { UserStatus } from './user-status.enum';

@Entity({ name: 'users' })
export class User extends BaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Index('UQ_users_email', { unique: true })
  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({
    type: 'varchar',
    length: 255,
    name: 'password_hash',
    select: false,
    nullable: true,
  })
  /** Null for somebody who only signs in with Google. */
  passwordHash!: string | null;

  /** Google's permanent number of the person. Their address can change. */
  @Index('UQ_users_google_id', { unique: true })
  @Column({
    type: 'varchar',
    length: 255,
    name: 'google_id',
    nullable: true,
    select: false,
  })
  googleId!: string | null;

  /** When the person proved that the address is theirs. */
  @Column({ type: 'timestamptz', name: 'email_verified_at', nullable: true })
  emailVerifiedAt!: Date | null;

  /** Sessions that began earlier have ended. */
  @Column({ type: 'timestamptz', name: 'sessions_valid_from', nullable: true })
  sessionsValidFrom!: Date | null;

  @Column({ type: 'enum', enum: UserRole, enumName: 'user_role_enum' })
  role!: UserRole;

  @Column({
    type: 'enum',
    enum: UserStatus,
    enumName: 'user_status_enum',
    default: UserStatus.ACTIVE,
  })
  status: UserStatus = UserStatus.ACTIVE;

  @OneToMany(() => Project, (project) => project.owner)
  projects!: Project[];
}
