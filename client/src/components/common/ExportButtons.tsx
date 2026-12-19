import { useState } from 'react'
import { printPage } from '../../lib/printPage'
import { saveFile } from '../../lib/saveFile'

interface ExportButtonsProps {
  /** The file name without its ending. */
  name: string
  loadCsv: () => Promise<Blob>
  onError: (message: string | null) => void
}

export function ExportButtons({ name, loadCsv, onError }: ExportButtonsProps) {
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true)
    onError(null)
    try {
      saveFile(await loadCsv(), `${name}.csv`)
    } catch {
      onError('The file could not be downloaded. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button className="button button--secondary" disabled={busy} onClick={() => void download()}>Download CSV</button>
      <button className="button button--secondary" onClick={() => printPage(name)}>Print or save as PDF</button>
    </>
  )
}
