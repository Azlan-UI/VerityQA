/** Opens the print dialog, which can also save a PDF. Closed details are printed too. */
export function printPage(title: string) {
  const closed = [...document.querySelectorAll<HTMLDetailsElement>('main details:not([open])')]
  const previousTitle = document.title
  closed.forEach((details) => (details.open = true))
  // The browser suggests the title as the file name.
  document.title = title
  window.addEventListener(
    'afterprint',
    () => {
      closed.forEach((details) => (details.open = false))
      document.title = previousTitle
    },
    { once: true },
  )
  window.print()
}
