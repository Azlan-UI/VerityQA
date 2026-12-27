import { useState } from 'react'
import { isMotionOn, setMotion } from '../lib/motion'

/** Whether things move by themselves, and the switch for it. */
export function useMotion(): [boolean, () => void] {
  const [on, setOn] = useState(isMotionOn)
  return [on, () => {
    setMotion(!on)
    setOn(!on)
  }]
}
