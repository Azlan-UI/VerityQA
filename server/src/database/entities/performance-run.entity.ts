import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { HttpMethod } from './api-endpoint.enums';
import { ApplicationConnection } from './application-connection.entity';
import { BaseEntity } from './base.entity';
import { Environment } from './environment.entity';
import type { EnvironmentType } from './environment.enums';
import { EvidenceArtifact } from './evidence-artifact.entity';
import { PerformanceRunStatus, PerformanceType } from './performance-run.enums';
import type { FailureAnalysis } from './test-result.entity';
import { User } from './user.entity';

/** One request that every simulated user sends, in order. */
export interface LoadRequest {
  /** The endpoint it was made from, which may have been deleted since. */
  endpointId: string;
  method: HttpMethod;
  /** The endpoint's path, with {name} parameters. Names it in reports. */
  path: string;
  /** What is sent: the path with its values and the query. */
  url: string;
  /** JSON as text. */
  body: string | null;
}

/** The pass mark. */
export interface LoadThresholds {
  /** 95% of the requests must be at least this fast. */
  p95Ms: number;
  maxErrorPercent: number;
}

/** Everything that decides the load, kept so old runs stay explainable. */
export interface PerformanceConfig {
  environmentName: string;
  environmentType: EnvironmentType;
  virtualUsers: number;
  requestsPerSecond: number;
  rampUpSeconds: number;
  durationSeconds: number;
  thinkTimeMs: number;
  /** Null when users send requests until the end. */
  requestsPerUser: number | null;
  thresholds: LoadThresholds;
  requests: LoadRequest[];
  /** Sent once, before the load. Its body has placeholders, not secrets. */
  signIn: LoadRequest | null;
}

export interface LoadStats {
  requests: number;
  failed: number;
  timeouts: number;
  errorPercent: number;
  requestsPerSecond: number;
  /** Null when no request was answered. */
  averageMs: number | null;
  p50Ms: number | null;
  p90Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  maxMs: number | null;
}

/** A part of the run with a steady number of users. */
export interface LoadStep extends LoadStats {
  users: number;
  fromSecond: number;
  toSecond: number;
  passed: boolean;
}

export interface PerformanceResults {
  totals: LoadStats & { receivedBytes: number };
  steps: LoadStep[];
  endpoints: (LoadStats & {
    method: HttpMethod;
    path: string;
    /** In the order of the run's steps. */
    steps: (LoadStats & { passed: boolean })[];
  })[];
  timeline: {
    second: number;
    users: number;
    requests: number;
    failed: number;
    p95Ms: number | null;
  }[];
  /** The highest load below which every step met the pass mark. */
  bestStep: { users: number; requestsPerSecond: number } | null;
  /** The load at which the pass mark was first missed. */
  degradedAtUsers: number | null;
  /** The endpoint that missed the pass mark first. */
  firstDegraded: { method: HttpMethod; path: string; users: number } | null;
  /** Why the run ended before its planned time. */
  stoppedEarly: string | null;
  /** The limits of the load generator itself. */
  generator: { version: string; cpus: number; memoryMb: number };
}

/**
 * One k6 run against one verified environment. At most one run per
 * environment can be active at a time (see the migration).
 */
@Entity({ name: 'performance_runs' })
export class PerformanceRun extends BaseEntity {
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
    enum: PerformanceType,
    enumName: 'performance_type_enum',
  })
  type!: PerformanceType;

  @Column({
    type: 'enum',
    enum: PerformanceRunStatus,
    enumName: 'performance_run_status_enum',
    default: PerformanceRunStatus.QUEUED,
  })
  status!: PerformanceRunStatus;

  @Column({ type: 'jsonb', name: 'config_json' })
  configJson!: PerformanceConfig;

  /** Updated while the run is active, so progress can be shown. */
  @Column({ type: 'jsonb', name: 'results_json', nullable: true })
  resultsJson!: PerformanceResults | null;

  @Column({ type: 'jsonb', name: 'ai_analysis_json', nullable: true })
  aiAnalysisJson!: FailureAnalysis | null;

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

  @OneToMany(() => EvidenceArtifact, (artifact) => artifact.performanceRun)
  evidence!: EvidenceArtifact[];
}
