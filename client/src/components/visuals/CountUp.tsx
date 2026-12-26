import { useEffect, useRef } from 'react'
import { canAnimate } from '../../lib/motion'

const DURATION_MS = 700

/** Counts up to a number when it appears. CSS cannot animate text, so this writes the text without rendering again. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element || value === 0 || !canAnimate()) return
    let frame = 0
    let start: number | undefined
    const show = (now: number) => {
      start ??= now
      const progress = Math.min(1, (now - start) / DURATION_MS)
      element.textContent = String(Math.round(value * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(show)
    }
    frame = requestAnimationFrame(show)
    return () => {
      cancelAnimationFrame(frame)
      element.textContent = String(value)
    }
  }, [value])

  return <span ref={ref} className="count-up">{value}</span>
}
