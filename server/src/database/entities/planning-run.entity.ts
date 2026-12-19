import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Project } from './project.entity';
import { Requirement } from './requirement.entity';
import { PlanningRunStatus } from './test-case.enums';
import { User } from './user.entity';

/** The model settings a run used, kept so its output stays explainable. */
export interface PlanningConfig {
  model: string;
  promptVersion: number;
  contextTokens: number;
  maxCases: number;
}

export interface PlanningSummary {
  created: number;
  /** Drafts the checks refused, and why. */
  rejected: { title: string; reason: string }[];
  /** Modules the model was not asked about, and why. */
  skipped: { module: string; reason: string }[];
  /** What the model says it could not tell from the evidence. */
  questions: string[];
}

/**
 * One request to the local AI model for draft test cases. At most one run per
 * requirement can be queued or running at a time (see the migration).
 */
@Entity({ name: 'planning_runs' })
export class PlanningRun extends BaseEntity {
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'uuid', name: 'requirement_id' })
  requirementId!: string;

  @ManyToOne(() => Requirement, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'requirement_id' })
  requirement!: Requirement;

  @Column({
    type: 'enum',
    enum: PlanningRunStatus,
    enumName: 'planning_run_status_enum',
    default: PlanningRunStatus.QUEUED,
  })
  status!: PlanningRunStatus;

  @Column({ type: 'jsonb', name: 'config_json' })
  configJson!: PlanningConfig;

  @Column({ type: 'jsonb', name: 'summary_json', nullable: true })
  summaryJson!: PlanningSummary | null;

  @Column({
    type: 'varchar',
    length: 500,
    name: 'error_summary',
    nullable: true,
  })
  errorSummary!: string | null;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'completed_at', nullable: true })
  completedAt!: Date | null;

  @Column({ type: 'uuid', name: 'created_by_id', nullable: true })
  createdById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_id' })
  createdBy!: User | null;
}
