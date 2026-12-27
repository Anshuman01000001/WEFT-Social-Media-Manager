import type { JSX } from 'react'
import { cn } from '../../lib/utils'
import { formatCountdown } from './model'

export type RingCue = 'early' | 'on_time' | 'overdue'

const CUE_COLOUR: Record<RingCue, string> = {
  early: 'text-emerald-600 dark:text-emerald-400',
  on_time: 'text-amber-500 dark:text-amber-400',
  overdue: 'text-red-600 dark:text-red-400',
}

const RADIUS = 20
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/**
 * The ring: drains clockwise as the deadline nears, with the time left in
 * the middle. Green while finishing now would still be early, amber in the
 * last 30% of the step, red past the deadline.
 */
export function Countdown({
  ms,
  fractionLeft,
  cue,
  label,
}: {
  ms: number
  fractionLeft: number
  cue: RingCue
  label: string
}): JSX.Element {
  return (
    <div
      role="timer"
      aria-label={label}
      data-cue={cue}
      className={cn('relative size-14 shrink-0', CUE_COLOUR[cue])}
    >
      <svg viewBox="0 0 48 48" className="size-full -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={RADIUS} fill="none" strokeWidth="4" className="stroke-muted" />
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fractionLeft)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="text-foreground absolute inset-0 grid place-items-center text-xs font-semibold tabular-nums">
        {formatCountdown(ms)}
      </span>
    </div>
  )
}
