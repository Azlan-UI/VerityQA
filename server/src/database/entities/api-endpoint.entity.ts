import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { ApiEndpointSource, HttpMethod } from './api-endpoint.enums';
import { ApplicationConnection } from './application-connection.entity';
import { BaseEntity } from './base.entity';

export interface ApiParameter {
  in: 'path' | 'query' | 'header' | 'cookie';
  name: string;
  required: boolean;
  description?: string;
  schema?: unknown;
  example?: unknown;
}

export interface ApiBody {
  contentType: string | null;
  required?: boolean;
  schema?: unknown;
  example?: unknown;
}

export interface ApiResponseExample {
  /** A status code, a range such as "2XX", or "default". */
  status: string;
  description?: string;
  contentType?: string | null;
  schema?: unknown;
  example?: unknown;
}

/**
 * One API operation. Its ID survives re-imports, so test cases can cite it
 * as evidence. Unique per connection by method and path, ignoring the names
 * of path parameters (see the migration).
 */
@Entity({ name: 'api_endpoints' })
export class ApiEndpoint extends BaseEntity {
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

  @Column({ type: 'enum', enum: HttpMethod, enumName: 'http_method_enum' })
  method!: HttpMethod;

  /** Relative to an environment's base URL, with {name} path parameters. */
  @Column({ type: 'varchar', length: 1024 })
  path!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  summary!: string | null;

  @Column({ type: 'varchar', length: 120, name: 'auth_type', nullable: true })
  authType!: string | null;

  @Column({ type: 'jsonb', name: 'parameters_json', default: () => "'[]'" })
  parametersJson!: ApiParameter[];

  @Column({ type: 'jsonb', name: 'request_schema_json', nullable: true })
  requestSchemaJson!: ApiBody | null;

  @Column({
    type: 'jsonb',
    name: 'response_examples_json',
    default: () => "'[]'",
  })
  responseExamplesJson!: ApiResponseExample[];

  /** The Postman request runs scripts, which need review before execution. */
  @Column({ type: 'boolean', name: 'has_scripts', default: false })
  hasScripts!: boolean;

  @Column({
    type: 'enum',
    enum: ApiEndpointSource,
    enumName: 'api_endpoint_source_enum',
  })
  source!: ApiEndpointSource;

  /** The run that first observed it; null for imported endpoints. */
  @Column({ type: 'uuid', name: 'discovery_run_id', nullable: true })
  discoveryRunId!: string | null;
}
