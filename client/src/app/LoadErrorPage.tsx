/** Shown when a page cannot be displayed, such as when its download failed. */
export function LoadErrorPage() {
  return (
    <main className="page-loading">
      <h1>This page could not be shown</h1>
      <p>Check your connection, then load the page again.</p>
      <button type="button" className="button" onClick={() => window.location.reload()}>
        Load again
      </button>
    </main>
  )
}
