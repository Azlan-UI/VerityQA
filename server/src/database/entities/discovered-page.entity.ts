import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { DiscoveryRun } from './discovery-run.entity';
import { DiscoveredPageStatus } from './discovery.enums';

export interface PageField {
  label: string | null;
  name: string | null;
  type: string;
  required: boolean;
}

export interface PageForm {
  name: string | null;
  method: string;
  action: string | null;
  fields: PageField[];
  buttons: string[];
}

/** What was visible on the page. Never contains values typed into fields. */
export interface PageElements {
  headings: { level: number; text: string }[];
  links: { text: string; url: string; external: boolean }[];
  buttons: string[];
  forms: PageForm[];
  /** Fields that are not inside a form. */
  fields: PageField[];
  landmarks: { role: string; name: string | null }[];
}

/** One page seen by one run. created_at is when it was discovered. */
@Entity({ name: 'discovered_pages' })
export class DiscoveredPage extends BaseEntity {
  @Column({ type: 'uuid', name: 'discovery_run_id' })
  discoveryRunId!: string;

  @ManyToOne(() => DiscoveryRun, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discovery_run_id' })
  discoveryRun!: DiscoveryRun;

  /** Always the run's project and connection; enforced by a composite key. */
  @Column({ type: 'uuid', name: 'project_id' })
  projectId!: string;

  @Column({ type: 'uuid', name: 'connection_id' })
  connectionId!: string;

  /** Unique per run. Secret-looking query values are redacted. */
  @Column({ type: 'varchar', length: 2048 })
  url!: string;

  @Column({ type: 'varchar', length: 1024 })
  path!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  title!: string | null;

  @Column({
    type: 'enum',
    enum: DiscoveredPageStatus,
    enumName: 'discovered_page_status_enum',
  })
  status!: DiscoveredPageStatus;

  @Column({ type: 'smallint', name: 'http_status', nullable: true })
  httpStatus!: number | null;

  /** Why the page is not accessible, or where it redirected to. */
  @Column({ type: 'varchar', length: 2048, nullable: true })
  detail!: string | null;

  /** Links followed from the start page to reach this one. */
  @Column({ type: 'smallint' })
  depth!: number;

  /** A guess from the page's structure, such as "Login" or "List". */
  @Column({ type: 'varchar', length: 60, name: 'page_type', nullable: true })
  pageType!: string | null;

  /** The application module this page probably belongs to; also a guess. */
  @Column({
    type: 'varchar',
    length: 60,
    name: 'module_candidate',
    nullable: true,
  })
  moduleCandidate!: string | null;

  /** Null unless the page was accessible. */
  @Column({ type: 'jsonb', name: 'elements_json', nullable: true })
  elementsJson!: PageElements | null;
}
