import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { TestResult } from './test-result.entity';
import { EvidenceKind } from './test-run.enums';

/** A file that a test left behind. The file itself is in artifact storage. */
@Entity({ name: 'evidence_artifacts' })
export class EvidenceArtifact extends BaseEntity {
  @Column({ type: 'uuid', name: 'test_result_id' })
  testResultId!: string;

  @ManyToOne(() => TestResult, (result) => result.evidence, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'test_result_id' })
  testResult!: TestResult;

  @Column({ type: 'enum', enum: EvidenceKind, enumName: 'evidence_kind_enum' })
  kind!: EvidenceKind;

  /** Relative to the storage folder. Never shown to users. */
  @Column({ type: 'varchar', length: 255, name: 'storage_path', select: false })
  storagePath!: string;

  @Column({ type: 'varchar', length: 100, name: 'content_type' })
  contentType!: string;

  @Column({ type: 'int', name: 'size_bytes' })
  sizeBytes!: number;

  @Column({ type: 'char', length: 64 })
  sha256!: string;
}
