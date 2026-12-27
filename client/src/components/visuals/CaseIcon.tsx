/** An object from the detective's desk for each part of a project. */
const DRAWINGS: Record<string, string> = {
  // The case board
  overview: 'M3 4h18v16H3zM7 8h4v4H7zM14 12h4v4h-4zM11 10l3 4',
  // A door key
  connections: 'M8.5 12.5a4 4 0 1 1 3-3L20 18v2.5h-3V18h-2.5v-2.500H12zM7 7h.01',
  // A magnifying glass
  discovery: 'M10 16a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM14.500 14.500 21 21M7.500 9A3 3 0 0 1 10 7',
  // A telegram
  'api-endpoints': 'M3 6h18v12H3zM3 6l9 7 9-7M3 18l6-6.500M21 18l-6-6.500',
  // A quill
  requirements: 'M20 3C11 4 7 9 6 16l-2 5M6 16c6 1 12-3 14-13M9 13l5-1M10.500 9.500l4.500-.500M4 21h9',
  // A notebook
  'test-cases': 'M6 3h13v18H6zM9.500 3v18M4 7h4M4 12h4M4 17h4M12.500 8h3.500M12.500 12h3.500',
  // Footprints
  'test-runs': 'M8 12c-2 0-3-2-3-4.500S6 3 7.500 3 10 5 10 7.500 9.500 12 8 12ZM5.700 14.200h3.800c0 2-.800 3-1.900 3s-1.900-1-1.900-3ZM16.500 15.500c-1.500 0-2-2-2-4.500S15.500 6.500 17 6.500s2.500 2 2.500 4.500-1 4.500-3 4.500ZM14.700 17.700h3.800c0 2-.800 3.300-1.900 3.300s-1.900-1.300-1.900-3.300Z',
  // A pocket watch
  'performance-runs': 'M12 21a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM12 7V4.500M10 4.500a2 2 0 1 1 4 0zM12 10.500V14l2.500 1.500',
  // A sealed case file
  report: 'M5 3h10l4 4v14H5zM15 3v4h4M8 8h4M8 11.500h8M12 19a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
}

export function CaseIcon({ name }: { name: string }) {
  return (
    <svg className="case-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={DRAWINGS[name]} pathLength="1" />
    </svg>
  )
}

/** The mark of VerityQA: a lens that finds a tick. */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="21" cy="21" r="15" /><path d="M32 32l11 11" className="brand-mark__handle" /><path d="M14 21l5 5.500L29 15.500" className="brand-mark__tick" />
    </svg>
  )
}
