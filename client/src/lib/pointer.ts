import { canAnimate, MOTION_CHANGED } from './motion'

/**
 * Everything that follows the mouse. Elements ask for it in their markup:
 *   data-depth="14"  a layer of a scene, moved by up to 14 pixels; far layers follow later
 *   data-tilt        a card that leans towards the mouse
 *   data-door        a door or window that opens as the mouse comes near (--open, 0 to 1)
 *   data-lens="x y"  the magnifying glass, with its resting place in the drawing
 * Touch screens, keyboards and people without motion get the resting state.
 */
const FOLLOWS = '[data-depth], [data-tilt], [data-door], [data-lens]'
const REACH = 230

type Values = [number, number]
const shown = new Map<HTMLElement | SVGGraphicsElement, Values>()
let mouse: { x: number; y: number; target: Element | null } | null = null
let frame = 0

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** Where the element should be, and how fast it goes there. */
function aim(element: HTMLElement | SVGGraphicsElement): { goal: Values; speed: number } {
  const { depth, lens } = element.dataset
  if (depth !== undefined) {
    const by = Number(depth)
    const goal: Values = mouse ? [(mouse.x / innerWidth - 0.5) * -2 * by, (mouse.y / innerHeight - 0.5) * -by] : [0, 0]
    return { goal, speed: 0.04 + Math.min(Math.abs(by), 40) / 500 }
  }
  if (lens !== undefined) {
    const matrix = (element as SVGGraphicsElement).ownerSVGElement?.getScreenCTM()
    // The lens first finishes its own search. Behind the form nobody would see it.
    if (!mouse || !matrix || mouse.target?.closest('.auth-card') || element.firstElementChild?.getAnimations().length) return { goal: [0, 0], speed: 0.06 }
    const [restX, restY] = lens.split(' ').map(Number)
    const point = new DOMPoint(mouse.x, mouse.y).matrixTransform(matrix.inverse())
    return { goal: [point.x - restX, point.y - restY], speed: 0.09 }
  }
  if (!mouse) return { goal: [0, 0], speed: 0.12 }
  if (element.dataset.door === undefined && !element.contains(mouse.target)) return { goal: [0, 0], speed: 0.12 }
  const box = element.getBoundingClientRect()
  const x = (mouse.x - box.left) / box.width - 0.5
  const y = (mouse.y - box.top) / box.height - 0.5
  if (element.dataset.door === undefined) return { goal: [-y * 7, x * 7], speed: 0.14 }
  // The distance to the edge of the bay: inside it the door is fully open.
  const away = Math.hypot(Math.max(0, Math.abs(x) - 0.5) * box.width, Math.max(0, Math.abs(y) - 0.5) * box.height)
  return { goal: [clamp(1 - away / REACH) ** 2, 0], speed: 0.13 }
}

function draw(element: HTMLElement | SVGGraphicsElement, [a, b]: Values) {
  if (element.dataset.door !== undefined) element.style.setProperty('--open', a.toFixed(3))
  else if (element.dataset.tilt !== undefined) element.style.transform = `perspective(900px) rotateX(${a.toFixed(2)}deg) rotateY(${b.toFixed(2)}deg)`
  else element.style.translate = `${a.toFixed(2)}px ${b.toFixed(2)}px`
}

function release(element: HTMLElement | SVGGraphicsElement) {
  element.style.removeProperty('--open')
  element.style.removeProperty('transform')
  element.style.removeProperty('translate')
  shown.delete(element)
}

function step() {
  frame = 0
  if (!canAnimate()) {
    for (const element of [...shown.keys()]) release(element)
    return
  }
  let moving = false
  const present = new Set(document.querySelectorAll<HTMLElement>(FOLLOWS))
  for (const element of shown.keys()) if (!present.has(element as HTMLElement)) shown.delete(element)
  // First read every place, then write, so that the page is laid out only once.
  const next = [...present].map((element) => {
    const { goal, speed } = aim(element)
    const now = shown.get(element) ?? [0, 0]
    const close = element.dataset.door === undefined ? 0.05 : 0.004
    const arrived = goal.every((value, i) => Math.abs(value - now[i]) < close)
    return { element, goal, arrived, values: arrived ? goal : (now.map((value, i) => value + (goal[i] - value) * speed) as Values) }
  })
  for (const { element, goal, arrived, values } of next) {
    if (arrived && goal[0] === 0 && goal[1] === 0) {
      if (shown.has(element)) release(element)
      continue
    }
    if (!arrived) moving = true
    shown.set(element, values)
    draw(element, values)
  }
  if (moving) frame = requestAnimationFrame(step)
}

function wake() {
  if (!frame) frame = requestAnimationFrame(step)
}

/** Listens once for the whole app. */
export function followPointer() {
  window.addEventListener('pointermove', ({ pointerType, clientX, clientY, target }) => {
    if (pointerType !== 'mouse' || !canAnimate()) return
    mouse = { x: clientX, y: clientY, target: target as Element | null }
    wake()
  }, { passive: true })
  // Scrolling moves the page under a mouse that stands still.
  window.addEventListener('scroll', () => mouse && wake(), { passive: true })
  document.documentElement.addEventListener('pointerleave', () => {
    mouse = null
    wake()
  })
  window.addEventListener(MOTION_CHANGED, wake)
}
