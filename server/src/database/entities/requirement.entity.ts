import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Project } from './project.entity';
import {
  ApplicationModule,
  RequirementSource,
  RequirementStatus,
  TestType,
} from './requirement.enums';
import { User } from './user.entity';

/** What a developer wants tested, in their own words, and its scope. */
@Entity({ name: 'requirements' })
export class Requirement extends BaseEntity {
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'text' })
  description!: string;

  /** Modules in scope. Only the developer adds to this. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  modules!: ApplicationModule[];

  /** Suggested modules that the developer chose to leave out. */
  @Column({
    type: 'text',
    array: true,
    name: 'declined_modules',
    default: () => "'{}'",
  })
  declinedModules!: ApplicationModule[];

  @Column({
    type: 'enum',
    enum: TestType,
    enumName: 'test_type_enum',
    array: true,
    name: 'test_types',
  })
  testTypes!: TestType[];

  @Column({
    type: 'enum',
    enum: RequirementSource,
    enumName: 'requirement_source_enum',
    default: RequirementSource.DEVELOPER,
  })
  source!: RequirementSource;

  @Column({
    type: 'enum',
    enum: RequirementStatus,
    enumName: 'requirement_status_enum',
    default: RequirementStatus.DRAFT,
  })
  status!: RequirementStatus;

  @Column({ type: 'uuid', name: 'created_by_id', nullable: true })
  createdById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_id' })
  createdBy!: User | null;

  @Column({ type: 'timestamptz', name: 'approved_at', nullable: true })
  approvedAt!: Date | null;

  @Column({ type: 'uuid', name: 'approved_by_id', nullable: true })
  approvedById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approved_by_id' })
  approvedBy!: User | null;
}
