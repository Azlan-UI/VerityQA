import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { Environment } from '../database/entities/environment.entity';

export type EnvironmentView = Omit<
  Environment,
  'connection' | 'credentialsEncrypted'
> & { hasCredentials: boolean };

export type ConnectionView = Omit<
  ApplicationConnection,
  'project' | 'environments'
> & { environments: EnvironmentView[] };

export interface PaginatedConnections {
  items: ConnectionView[];
  total: number;
  page: number;
  limit: number;
}

/** Listed field by field so a new private column is never returned. */
export function toEnvironmentView(environment: Environment): EnvironmentView {
  return {
    id: environment.id,
    projectId: environment.projectId,
    connectionId: environment.connectionId,
    name: environment.name,
    type: environment.type,
    baseUrl: environment.baseUrl,
    configJson: environment.configJson,
    status: environment.status,
    verificationStatus: environment.verificationStatus,
    verifiedAt: environment.verifiedAt,
    verificationToken: environment.verificationToken,
    hasCredentials: Boolean(environment.credentialsEncrypted),
    createdAt: environment.createdAt,
    updatedAt: environment.updatedAt,
  };
}

export function toConnectionView(
  connection: ApplicationConnection,
): ConnectionView {
  return {
    id: connection.id,
    projectId: connection.projectId,
    name: connection.name,
    kind: connection.kind,
    allowedHosts: connection.allowedHosts,
    status: connection.status,
    authorizationConfirmedAt: connection.authorizationConfirmedAt,
    environments: connection.environments.map(toEnvironmentView),
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt,
  };
}
