import type { Project, User } from '../../types/api'

/** Only archived projects can be deleted, and not those that an administrator archived. */
export const canDelete = (project: Project, user: User | null) =>
  project.status === 'ARCHIVED' && (!project.archivedByAdmin || user?.role === 'ADMIN')
