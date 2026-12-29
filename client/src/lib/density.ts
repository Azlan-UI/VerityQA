const KEY = 'verityqa.compact'
const root = document.documentElement

export const isCompact = () => root.dataset.density === 'compact'

/** Shows more rows on a screen. Only this browser remembers it. */
export function setCompact(compact: boolean) {
  if (compact) root.dataset.density = 'compact'
  else delete root.dataset.density
  try {
    if (compact) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Without storage, the choice lasts until the page is loaded again.
  }
}

export function restoreDensity() {
  try {
    if (localStorage.getItem(KEY)) root.dataset.density = 'compact'
  } catch {
    // The usual view it is.
  }
}
