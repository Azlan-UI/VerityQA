const KEY = 'verityqa.motion'

/** Tells whatever follows the mouse to return to its place. */
export const MOTION_CHANGED = 'verityqa:motion'

/** The user's own choice. The system's "reduce motion" setting applies on top of it. */
export function isMotionOn(): boolean {
  return document.documentElement.dataset.motion !== 'off'
}

export function setMotion(on: boolean) {
  document.documentElement.dataset.motion = on ? 'on' : 'off'
  window.dispatchEvent(new Event(MOTION_CHANGED))
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

/** Applies the saved choice before the first screen appears. */
export function restoreMotion() {
  try {
    if (localStorage.getItem(KEY) === 'off') document.documentElement.dataset.motion = 'off'
  } catch {
    // Without storage, motion stays on.
  }
}

export function canAnimate(): boolean {
  return isMotionOn() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Waits for an animation to be seen; without motion it does not wait at all. */
export function letPlay(milliseconds: number): Promise<void> {
  return canAnimate() ? new Promise((done) => setTimeout(done, milliseconds)) : Promise.resolve()
}
