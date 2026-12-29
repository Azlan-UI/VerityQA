/** Things move unless the system's "reduce motion" setting is on. */
export function canAnimate(): boolean {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Waits for an animation to be seen; without motion it does not wait at all. */
export function letPlay(milliseconds: number): Promise<void> {
  return canAnimate() ? new Promise((done) => setTimeout(done, milliseconds)) : Promise.resolve()
}
