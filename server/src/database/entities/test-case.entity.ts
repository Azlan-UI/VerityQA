import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { ApiEndpoint } from './api-endpoint.entity';
import { HttpMethod } from './api-endpoint.enums';
import { BaseEntity } from './base.entity';
import { DiscoveredPage } from './discovered-page.entity';
import { PlanningRun } from './planning-run.entity';
import { Project } from './project.entity';
import { Requirement } from './requirement.entity';
import { ApplicationModule, TestType } from './requirement.enums';
import {
  AssertionType,
  StepAction,
  TestCaseAuthor,
  TestCasePriority,
  TestCaseStatus,
} from './test-case.enums';
import { User } from './user.entity';

/** Which fields are set depends on the action. */
export interface TestStep {
  action: StepAction;
  /** The visible name of a button, link or field. */
  target?: string;
  value?: string;
  method?: HttpMethod;
  /** Relative to the environment's base URL. */
  path?: string;
  /** A JSON document, as text. */
  body?: string;
}

export interface TestAssertion {
  type: AssertionType;
  target?: string;
  value?: string;
}

/** Used in steps as {{name}}. Real accounts are never stored here. */
export interface TestInput {
  name: string;
  value: string;
}

@Entity({ name: 'test_cases' })
export class TestCase extends BaseEntity {
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'uuid', name: 'requirement_id', nullable: true })
  requirementId!: string | null;

  @ManyToOne(() => Requirement, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requirement_id' })
  requirement!: Requirement | null;

  /** The AI run that drafted it, if any. */
  @Column({ type: 'uuid', name: 'planning_run_id', nullable: true })
  planningRunId!: string | null;

  @ManyToOne(() => PlanningRun, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'planning_run_id' })
  planningRun!: PlanningRun | null;

  @Column({ type: 'varchar', length: 60 })
  module!: ApplicationModule;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'enum', enum: TestType, enumName: 'test_type_enum' })
  type!: TestType;

  @Column({
    type: 'enum',
    enum: TestCasePriority,
    enumName: 'test_case_priority_enum',
    default: TestCasePriority.MEDIUM,
  })
  priority!: TestCasePriority;

  @Column({ type: 'jsonb', name: 'preconditions_json', default: () => "'[]'" })
  preconditionsJson!: string[];

  @Column({ type: 'jsonb', name: 'input_data_json', default: () => "'[]'" })
  inputDataJson!: TestInput[];

  @Column({ type: 'jsonb', name: 'steps_json', default: () => "'[]'" })
  stepsJson!: TestStep[];

  @Column({ type: 'jsonb', name: 'assertions_json', default: () => "'[]'" })
  assertionsJson!: TestAssertion[];

  @Column({ type: 'text', name: 'expected_result', nullable: true })
  expectedResult!: string | null;

  /** What the evidence does not confirm, for the reviewer to check. */
  @Column({ type: 'jsonb', name: 'assumptions_json', default: () => "'[]'" })
  assumptionsJson!: string[];

  /** The discovered page or endpoint this test is based on. */
  @Column({ type: 'uuid', name: 'target_page_id', nullable: true })
  targetPageId!: string | null;

  @ManyToOne(() => DiscoveredPage, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'target_page_id' })
  targetPage!: DiscoveredPage | null;

  @Column({ type: 'uuid', name: 'target_endpoint_id', nullable: true })
  targetEndpointId!: string | null;

  @ManyToOne(() => ApiEndpoint, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'target_endpoint_id' })
  targetEndpoint!: ApiEndpoint | null;

  @Column({
    type: 'enum',
    enum: TestCaseStatus,
    enumName: 'test_case_status_enum',
    default: TestCaseStatus.DRAFT,
  })
  status!: TestCaseStatus;

  @Column({
    type: 'enum',
    enum: TestCaseAuthor,
    enumName: 'test_case_author_enum',
    name: 'generated_by',
    default: TestCaseAuthor.DEVELOPER,
  })
  generatedBy!: TestCaseAuthor;

  @Column({
    type: 'varchar',
    length: 500,
    name: 'rejection_reason',
    nullable: true,
  })
  rejectionReason!: string | null;

  /** When it was last approved or rejected; cleared by an edit. */
  @Column({ type: 'timestamptz', name: 'reviewed_at', nullable: true })
  reviewedAt!: Date | null;

  @Column({ type: 'uuid', name: 'reviewed_by_id', nullable: true })
  reviewedById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by_id' })
  reviewedBy!: User | null;

  @Column({ type: 'uuid', name: 'created_by_id', nullable: true })
  createdById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_id' })
  createdBy!: User | null;
}
