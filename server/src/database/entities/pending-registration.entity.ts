import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** A sign-up whose email address is not confirmed yet. It is not an account. */
@Entity({ name: 'pending_registrations' })
export class PendingRegistration extends BaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Index('IDX_pending_registrations_email')
  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 255, name: 'password_hash' })
  passwordHash!: string;

  /** Null if the address already has an account: then no code is right. */
  @Column({ type: 'varchar', length: 64, name: 'code_hash', nullable: true })
  codeHash!: string | null;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  @Index('IDX_pending_registrations_expires_at')
  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;
}
