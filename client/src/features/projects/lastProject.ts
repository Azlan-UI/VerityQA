const KEY = 'verityqa.lastProject'

/** The dashboard leads back to the project that was opened last in this browser. */
export function rememberProject(id: string) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Without storage, the dashboard shows the first project.
  }
}

export function lastProject(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
