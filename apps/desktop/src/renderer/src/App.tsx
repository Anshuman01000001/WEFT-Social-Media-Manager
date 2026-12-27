import { MotionConfig } from 'motion/react'
import type { JSX } from 'react'
import { Shell } from './app/Shell'

export function App(): JSX.Element {
  // Animations follow the OS "reduce motion" setting: fades stay, movement goes.
  return (
    <MotionConfig reducedMotion="user">
      <Shell />
    </MotionConfig>
  )
}
