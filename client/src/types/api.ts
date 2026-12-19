export interface ApiInfo {
  name: string
  version: string
  status: 'ok'
}

export type UserRole = 'ADMIN' | 'DEVELOPER'
export type UserStatus = 'ACTIVE' | 'DISABLED'
export type ProjectStatus = 'ACTIVE' | 'ARCHIVED'

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
  status: UserStatus
  createdAt: string
  updatedAt: string
}

export interface AuthResponse {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: string
  user: User
}

export interface Project {
  id: string
  name: string
  description: string | null
  status: ProjectStatus
  ownerId: string
  createdAt: string
  updatedAt: string
}

export interface PaginatedProjects {
  items: Project[]
  total: number
  page: number
  limit: number
}

export type ConnectionKind = 'WEBSITE' | 'API' | 'BOTH'
export type ConnectionStatus = 'ACTIVE' | 'ARCHIVED'
export type EnvironmentType = 'DEVELOPMENT' | 'STAGING' | 'TESTING' | 'PRODUCTION'
export type EnvironmentStatus = 'ENABLED' | 'DISABLED'
export type VerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'FAILED'

export interface Environment {
  id: string
  projectId: string
  connectionId: string
  name: string
  type: EnvironmentType
  baseUrl: string
  configJson: Record<string, unknown>
  status: EnvironmentStatus
  verificationStatus: VerificationStatus
  verifiedAt: string | null
  hasCredentials: boolean
  createdAt: string
  updatedAt: string
}

export interface Connection {
  id: string
  projectId: string
  name: string
  kind: ConnectionKind
  allowedHosts: string[]
  status: ConnectionStatus
  authorizationConfirmedAt: string
  environments: Environment[]
  createdAt: string
  updatedAt: string
}

export interface PaginatedConnections {
  items: Connection[]
  total: number
  page: number
  limit: number
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type ApiEndpointSource = 'POSTMAN' | 'OPENAPI' | 'OBSERVED'

export interface ApiEndpoint {
  id: string
  projectId: string
  connectionId: string
  method: HttpMethod
  path: string
  summary: string | null
  authType: string | null
  hasScripts: boolean
  source: ApiEndpointSource
  createdAt: string
  updatedAt: string
}

export interface ApiEndpointDetails extends ApiEndpoint {
  parametersJson: {
    in: 'path' | 'query' | 'header' | 'cookie'
    name: string
    required: boolean
    description?: string
  }[]
  requestSchemaJson: {
    contentType: string | null
    required?: boolean
    schema?: unknown
    example?: unknown
  } | null
  responseExamplesJson: {
    status: string
    description?: string
    schema?: unknown
    example?: unknown
  }[]
}

export interface PaginatedApiEndpoints {
  items: ApiEndpoint[]
  total: number
  page: number
  limit: number
}

export interface ApiImportResult {
  connectionId: string
  source: ApiEndpointSource
  title: string
  created: number
  updated: number
  skippedCount: number
  skipped: { name: string; reason: string }[]
}

export interface ApiMessage {
  message: string | string[]
  error?: string
  statusCode?: number
}
