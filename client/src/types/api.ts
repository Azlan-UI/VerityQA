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

export interface ApiMessage {
  message: string | string[]
  error?: string
  statusCode?: number
}
