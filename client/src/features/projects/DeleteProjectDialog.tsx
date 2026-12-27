import { FormDialog } from '../../components/common/FormDialog'
import { projectsApi } from '../../lib/apiClient'
import type { Project } from '../../types/api'

interface DeleteProjectDialogProps {
  project: Project
  onDeleted: () => void
  onClose: () => void
}

export function DeleteProjectDialog({ project, onDeleted, onClose }: DeleteProjectDialogProps) {
  return (
    <FormDialog
      title={`Delete ${project.name} for good?`}
      submitLabel="Delete project"
      savingLabel="Deleting..."
      danger
      onSubmit={async () => {
        await projectsApi.removePermanently(project.id)
        onDeleted()
      }}
      onClose={onClose}
    >
      <p className="muted">
        This also deletes its connections, requirements, test cases, runs, results and evidence. It cannot be undone. To keep the history, leave the project archived.
      </p>
    </FormDialog>
  )
}
