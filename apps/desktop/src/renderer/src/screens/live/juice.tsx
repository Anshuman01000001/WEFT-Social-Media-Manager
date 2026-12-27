import { useText } from '../../app/timeFormat'
/**
 * The small rewards on the Live workflows screen (KAN-21 "Visual juice").
 * Short and contained to the row: this is a work tool, so a completion should
 * feel good without taking over the screen.
 *
 *   any step done   the check pops and a wash sweeps across the step line
 *                   (green when early or on time, grey when late)
 *   early           plus a small burst of dots in the workflow's colour (KAN-59)
 *   minutes banked  "+N min" floats up from the row's counter, which counts up
 *   last step done  the row tints and reads "Complete", then collapses (RunRow)
 *
 * Reduced motion (the OS setting) keeps the fades and drops the movement.
 */
import type { CompletionTiming } from '@weft/shared'
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type JSX } from 'react'
import { cn } from '../../lib/utils'
import { formatBanked } from './model'

/** How long a just-done step keeps its celebration. */
export const CELEBRATE_MS = 1200
/** How long a finished run stays on screen, reading "Complete", before it collapses. */
export const ENDING_HOLD_MS = 1100

const EASE_OUT = [0.22, 1, 0.36, 1] as const

/** The wash that sweeps left to right across a just-done step line, then fades. */
export function Sweep({ timing }: { timing: CompletionTiming }): JSX.Element {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-md">
      <motion.span
        className={cn(
          'absolute inset-0 origin-left',
          timing === 'late' ? 'bg-muted-foreground/15' : 'bg-emerald-500/20',
        )}
        initial={{ scaleX: 0, opacity: 1 }}
        animate={{ scaleX: 1, opacity: [1, 1, 0] }}
        transition={{
          scaleX: { duration: 0.45, ease: EASE_OUT },
          opacity: { duration: 1, times: [0, 0.55, 1] },
        }}
      />
    </span>
  )
}

/** The step icon, springing in when it turns into a check. */
export function PopIn({
  popping,
  children,
}: {
  popping: boolean
  children: JSX.Element
}): JSX.Element {
  return (
    <motion.span
      key={popping ? 'pop' : 'still'}
      className="grid shrink-0 place-items-center"
      initial={popping ? { scale: 0.4, opacity: 0.4 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 14 }}
    >
      {children}
    </motion.span>
  )
}

const BURST_DOTS = 10

/** The early reward: a small ring of dots in the workflow's colour, gone in under a second. */
export function Burst({ color }: { color: string }): JSX.Element | null {
  const reduced = useReducedMotion()
  if (reduced) return null
  return (
    <span aria-hidden data-burst className="pointer-events-none absolute top-1/2 left-1/2">
      {Array.from({ length: BURST_DOTS }, (_, i) => {
        const angle = (i / BURST_DOTS) * 2 * Math.PI + 0.3
        const distance = 16 + (i % 3) * 4
        return (
          <motion.span
            key={i}
            className="absolute -top-[3px] -left-[3px] size-1.5 rounded-full"
            style={{ backgroundColor: color }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(angle) * distance,
              y: Math.sin(angle) * distance,
              opacity: 0,
              scale: 0.4,
            }}
            transition={{ duration: 0.7, ease: EASE_OUT, delay: 0.05 }}
          />
        )
      })}
    </span>
  )
}

/**
 * "+N min banked" on the collapsed row. When it goes up, the number counts up,
 * gives a small bump, and "+N min" floats up from it.
 */
export function BankedCounter({ minutes }: { minutes: number }): JSX.Element | null {
  const t = useText()
  const previous = useRef(minutes)
  const [shown, setShown] = useState(minutes)
  const [gain, setGain] = useState<{ id: number; minutes: number } | null>(null)

  useEffect(() => {
    const from = previous.current
    previous.current = minutes
    if (minutes <= from) {
      setShown(minutes)
      return
    }
    setGain({ id: Date.now(), minutes: minutes - from })
    const controls = animate(from, minutes, {
      duration: 0.6,
      ease: 'easeOut',
      onUpdate: (value) => setShown(Math.round(value)),
    })
    return () => controls.stop()
  }, [minutes])

  if (minutes <= 0 && shown <= 0) return null
  return (
    <span className="relative shrink-0 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      <motion.span
        key={gain?.id ?? 'still'}
        className="inline-block"
        initial={gain ? { scale: 1 } : false}
        animate={gain ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
      >
        {formatBanked(Math.max(shown, 0)).replace('banked', t('banked', 'acumulados'))}
      </motion.span>
      <AnimatePresence>
        {gain && (
          <motion.span
            key={gain.id}
            aria-hidden
            data-gain
            className="pointer-events-none absolute -top-1 left-0 whitespace-nowrap"
            initial={{ y: 0, opacity: 0 }}
            animate={{ y: -16, opacity: [0, 1, 0] }}
            transition={{ duration: 1, ease: 'easeOut' }}
            onAnimationComplete={() => setGain((g) => (g?.id === gain.id ? null : g))}
          >
            +{gain.minutes} min
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
