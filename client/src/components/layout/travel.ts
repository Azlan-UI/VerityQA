import { PROJECT_SECTIONS } from '../../features/projects/sections'

/** Where a screen lies on the way from the dashboard to the report. */
function place(path: string): number {
  const [area, id, section, item] = path.split('/').filter(Boolean)
  if (!area) return 0
  if (area !== 'projects') return 100
  if (!id) return 1
  if (!section) return 2
  return 3 + PROJECT_SECTIONS.findIndex((room) => room.path === section) + (item ? 0.5 : 0)
}

/** Pages further along arrive from the right, earlier ones from the left (motion.css). */
export function directionOf(from: string, to: string): 'forward' | 'back' | 'none' {
  const distance = place(to) - place(from)
  return distance > 0 ? 'forward' : distance < 0 ? 'back' : 'none'
}
