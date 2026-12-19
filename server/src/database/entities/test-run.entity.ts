import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { ApplicationConnection } from './application-connection.entity';
import { BaseEntity } from './base.entity';
import { Environment } from './environment.entity';
import { EnvironmentType } from './environment.enums';
import type { ApplicationModule, TestType } from './requirement.enums';
import { TestRunStatus } from './test-run.enums';
import { User } from './user.entity';

/** What the developer chose to run. */
export interface TestRunScope {
  /** Empty when the tests were not picked by module. */
  modules: ApplicationModule[];
  types: TestType[];
  /** Whether the developer picked the tests one by one. */
  picked: boolean;
}

/** The target and limits of a run, kept so old runs stay explainable. */
export interface TestRunConfig {
  environmentName: string;
  environmentType: EnvironmentType;
  browser: 'chromium';
  testTimeoutMs: number;
  runTimeoutMs: number;
  technicalRetries: number;
}

export interface TestRunSummary {
  passed: number;
  failed: number;
  blocked: number;
  skipped: number;
  inconclusive: number;
}

/**
 * One execution of approved test cases against one environment. At most one
 * run per environment can be active at a time (see the migration).
 */
@Entity({ name: 'test_runs' })
export class TestRun extends BaseEntity {
  /** Always the connection's project; enforced by a composite foreign key. */
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @Column({ type: 'uuid', name: 'connection_id' })
  connectionId!: string;

  @ManyToOne(() => ApplicationConnection, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'connection_id' })
  connection!: ApplicationConnection;

  /** Null once the environment is deleted; the run itself is kept. */
  @Column({ type: 'uuid', name: 'environment_id', nullable: true })
  environmentId!: string | null;

  @ManyToOne(() => Environment, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'environment_id' })
  environment!: Environment | null;

  /** The environment's base URL when the run was created. */
  @Column({ type: 'varchar', length: 2048, name: 'base_url' })
  baseUrl!: string;

  @Column({
    type: 'enum',
    enum: TestRunStatus,
    enumName: 'test_run_status_enum',
    default: TestRunStatus.QUEUED,
  })
  status!: TestRunStatus;

  @Column({ type: 'jsonb', name: 'scope_json' })
  scopeJson!: TestRunScope;

  @Column({ type: 'jsonb', name: 'config_json' })
  configJson!: TestRunConfig;

  @Column({ type: 'int', name: 'total_tests' })
  totalTests!: number;

  /** Set when the run ends. */
  @Column({ type: 'jsonb', name: 'summary_json', nullable: true })
  summaryJson!: TestRunSummary | null;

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
