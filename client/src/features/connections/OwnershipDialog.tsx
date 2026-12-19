import { FormDialog } from '../../components/common/FormDialog'
import { ApiError, connectionsApi } from '../../lib/apiClient'
import { saveFile } from '../../lib/saveFile'
import type { Environment } from '../../types/api'

const FILE_PATH = '/.well-known/verityqa.txt'

interface OwnershipDialogProps {
  environment: Environment
  onClose: () => void
  onDone: (message: string) => void
}

/** Only someone who controls a site can put the token on it. */
export function OwnershipDialog({ environment, onClose, onDone }: OwnershipDialogProps) {
  const { id, name, projectId, connectionId, baseUrl, verificationToken } = environment

  async function check() {
    const { problem } = await connectionsApi.verifyOwnership(projectId, connectionId, id)
    if (problem) throw new ApiError(problem)
    onDone(`Ownership of ${name} verified. You can run performance tests against it.`)
  }

  return (
    <FormDialog title={`Verify ownership of ${name}`} submitLabel="Check now" onSubmit={check} onClose={onClose}>
      <p className="muted">
        A performance test sends a lot of traffic, so VerityQA first checks that you control the site. Put this file on it, then check.
      </p>
      <dl className="detail-list">
        <div><dt>Address of the file</dt><dd className="endpoint-path">{new URL(baseUrl).origin}{FILE_PATH}</dd></div>
        <div><dt>Content, and nothing else</dt><dd><code>{verificationToken}</code></dd></div>
      </dl>
      <div>
        <button
          type="button"
          className="button button--secondary button--sm"
          onClick={() => saveFile(new Blob([verificationToken], { type: 'text/plain' }), 'verityqa.txt')}
        >
          Download the file
        </button>
      </div>
      <p className="muted">Leave the file there. Every performance test checks it again.</p>
    </FormDialog>
  )
}
