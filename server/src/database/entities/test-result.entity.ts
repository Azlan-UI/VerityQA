import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { BaseEntity } from './base.entity';
import { EvidenceArtifact } from './evidence-artifact.entity';
import type { ApplicationModule, TestType } from './requirement.enums';
import {
  TestCase,
  type TestAssertion,
  type TestInput,
  type TestStep,
} from './test-case.entity';
import type { TestCasePriority } from './test-case.enums';
import { TestResultStatus } from './test-run.enums';
import { TestRun } from './test-run.entity';

/** The approved test as it was when the run was created. */
export interface TestSnapshot {
  title: string;
  module: ApplicationModule;
  type: TestType;
  priority: TestCasePriority;
  preconditions: string[];
  inputData: TestInput[];
  steps: TestStep[];
  assertions: TestAssertion[];
  expectedResult: string | null;
}

export interface StepOutcome {
  ok: boolean;
  durationMs: number;
  /** What happened, with secrets removed. */
  detail: string | null;
}

export interface CheckOutcome {
  ok: boolean;
  /** What was found instead, with secrets removed. */
  detail: string | null;
}

/** In the order of the snapshot's steps and assertions. */
export interface TestMetrics {
  steps: StepOutcome[];
  checks: CheckOutcome[];
}

/** An opinion of the local AI model. It never changes the result. */
export interface FailureAnalysis {
  status: 'QUEUED' | 'COMPLETED' | 'FAILED';
  requestedAt: string;
  model: string;
  observed?: string;
  possibleCauses?: string[];
  severity?: 'HIGH' | 'MEDIUM' | 'LOW';
  nextSteps?: string[];
  error?: string;
}

/**
 * One test in one run. Created with the run, so the snapshot cannot change
 * afterwards. Never overwritten by another run.
 */
@Entity({ name: 'test_results' })
export class TestResult extends BaseEntity {
  @Column({ type: 'uuid', name: 'test_run_id' })
  testRunId!: string;

  @ManyToOne(() => TestRun, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'test_run_id' })
  testRun!: TestRun;

  @Column({ type: 'uuid', name: 'test_case_id', nullable: true })
  testCaseId!: string | null;

  @ManyToOne(() => TestCase, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'test_case_id' })
  testCase!: TestCase | null;

  /** Order within the run, starting at 0. */
  @Column({ type: 'smallint' })
  position!: number;

  @Column({ type: 'jsonb', name: 'snapshot_json' })
  snapshotJson!: TestSnapshot;

  /** Null until the test has ended. */
  @Column({
    type: 'enum',
    enum: TestResultStatus,
    enumName: 'test_result_status_enum',
    nullable: true,
  })
  status!: TestResultStatus | null;

  /** Starts of this test. More than one means a technical retry. */
  @Column({ type: 'smallint', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'int', name: 'duration_ms', nullable: true })
  durationMs!: number | null;

  /** Why it did not pass, with secrets removed. */
  @Column({
    type: 'varchar',
    length: 1000,
    name: 'error_summary',
    nullable: true,
  })
  errorSummary!: string | null;

  @Column({ type: 'jsonb', name: 'metrics_json', nullable: true })
  metricsJson!: TestMetrics | null;

  @Column({ type: 'jsonb', name: 'ai_analysis_json', nullable: true })
  aiAnalysisJson!: FailureAnalysis | null;

  @OneToMany(() => EvidenceArtifact, (artifact) => artifact.testResult)
  evidence!: EvidenceArtifact[];
}
