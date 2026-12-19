import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { ApplicationConnection } from './application-connection.entity';
import { BaseEntity } from './base.entity';
import { DiscoveryRunStatus } from './discovery.enums';
import { Environment } from './environment.entity';
import { User } from './user.entity';

/** The limits that applied to a run, kept so old runs stay explainable. */
export interface DiscoveryLimits {
  maxPages: number;
  maxDepth: number;
  requestIntervalMs: number;
  maxDurationMs: number;
  pageTimeoutMs: number;
  pageRetries: number;
  maxDownloadBytes: number;
}

export interface DiscoverySummary {
  pages: number;
  endpointsAdded: number;
  endpointsSeen: number;
  /** The limit that ended the crawl early, or null if it finished. */
  stoppedBy: 'PAGES' | 'TIME' | 'DATA' | null;
  /** Hosts the pages wanted to contact that are not allowed. */
  blockedHosts: string[];
  /** Links not opened because following them could change something. */
  skippedLinks: string[];
}

/**
 * One crawl of one environment. At most one run per environment can be
 * queued or running at a time (see the migration).
 */
@Entity({ name: 'discovery_runs' })
export class DiscoveryRun extends BaseEntity {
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

  /** Extra paths the developer asked to visit. */
  @Column({
    type: 'text',
    array: true,
    name: 'start_paths',
    default: () => "'{}'",
  })
  startPaths!: string[];

  @Column({
    type: 'enum',
    enum: DiscoveryRunStatus,
    enumName: 'discovery_run_status_enum',
    default: DiscoveryRunStatus.QUEUED,
  })
  status!: DiscoveryRunStatus;

  @Column({ type: 'jsonb', name: 'limits_json' })
  limitsJson!: DiscoveryLimits;

  @Column({ type: 'jsonb', name: 'summary_json', nullable: true })
  summaryJson!: DiscoverySummary | null;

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
