/**
 * The rules engine: every decision about time, in one place.
 *
 * Pure functions only. No Electron, no SQL and no `Date.now()`: the caller
 * passes `now`, read from an injected `Clock`. The worker uses these to write
 * (open runs, fix deadlines, mark overdue, end runs); the app uses the same
 * functions to read (countdowns, sorting, the reward), so the two can never
 * disagree.
 *
 * Units: timestamps are UTC epoch milliseconds; estimates and intervals are
 * whole minutes. Steps are passed in position order and addressed by their
 * 0-based index in that list.
 *
 * The reasoning lives in the design notes: Rules engine, Status from
 * timestamps, Time zones.
 */
import type { RunStatus, StepRunStatus } from './types'

/** One minute, in milliseconds. */
export const MINUTE_MS = 60_000

/** A step is early when it is done with at least this share of its own estimate left. */
export const DEFAULT_EARLY_THRESHOLD = 0.3

/** A gap shorter than this between one run's end and the next start earns a warning. */
export const SHORT_BURST_MINUTES = 12 * 60

/**
 * How late a run may open before it is marked as a network recovery. The tick
 * fires once a minute, so a minute or two of lateness is normal.
 */
export const DEFAULT_RECOVERY_GRACE_MS = 5 * MINUTE_MS

/**
 * The recovery grace period on a clock running `scale` times faster: the same
 * five real minutes, measured in that clock's time. At scale 60 a tick that
 * fires one real minute late is an hour late in demo time, so without this
 * every demo run would carry the "network recovery" mark.
 */
export function recoveryGraceFor(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RangeError(`scale must be a positive number, got ${scale}`)
  }
  return DEFAULT_RECOVERY_GRACE_MS * scale
}

/** How a completed step compares with its deadline. */
export type CompletionTiming = 'early' | 'on_time' | 'late'

/** The two facts about a step run that every rule needs. */
export interface StepProgress {
  /** Fixed at run start. Never moves. */
  dueAt: number
  completedAt: number | null
}

function assertPositiveMinutes(value: number, what: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${what} must be a positive number of minutes, got ${value}`)
  }
}

function assertIndex(steps: readonly StepProgress[], index: number): StepProgress {
  const step = steps[index]
  if (step === undefined) {
    throw new RangeError(`step index ${index} is outside a run of ${steps.length} steps`)
  }
  return step
}

/** The final step, which ends the run when it is done or when its deadline passes. */
function lastStep(steps: readonly StepProgress[]): StepProgress {
  const last = steps[steps.length - 1]
  if (!last) throw new RangeError('a run needs at least one step')
  return last
}

function lastDueAt(steps: readonly StepProgress[]): number {
  if (steps.length === 0) throw new RangeError('a run needs at least one step')
  return Math.max(...steps.map((step) => step.dueAt))
}

// --- Workflow totals and the editor's interval rules (KAN-31) ---------------

/** The workflow's total time. Computed from the steps, never stored. */
export function totalEstimateMinutes(estimates: readonly number[]): number {
  return estimates.reduce((sum, minutes) => sum + minutes, 0)
}

/**
 * The repeat interval must be longer than the workflow's total time. That is
 * what guarantees two runs of the same workflow never overlap.
 */
export function isRepeatIntervalValid(intervalMinutes: number, totalMinutes: number): boolean {
  return intervalMinutes > totalMinutes
}

/** A valid interval that leaves less than 12 hours between runs: ask "are you sure?". */
export function isShortBurst(intervalMinutes: number, totalMinutes: number): boolean {
  return (
    isRepeatIntervalValid(intervalMinutes, totalMinutes) &&
    intervalMinutes - totalMinutes < SHORT_BURST_MINUTES
  )
}

// --- Cadence -----------------------------------------------------------------

/** A run the tick should open now. */
export interface DueSlot {
  /** The scheduled start of the run to open. Deadlines count from here. */
  slot: number
  /** Older slots missed while the worker was down. They are not opened. */
  skippedSlots: number
  /** The workflow's next start, always after `now`. */
  nextStartAt: number
}

/**
 * Whether a workflow is due to start a run, and which slot it is.
 *
 * Slots sit on a fixed grid: the previous scheduled start plus the interval,
 * so the cadence never drifts and daylight saving cannot shift it. After an
 * outage only the most recent missed slot is opened; older ones are skipped.
 */
export function dueSlot(nextStartAt: number, intervalMinutes: number, now: number): DueSlot | null {
  assertPositiveMinutes(intervalMinutes, 'the repeat interval')
  if (now < nextStartAt) return null

  const intervalMs = intervalMinutes * MINUTE_MS
  const skippedSlots = Math.floor((now - nextStartAt) / intervalMs)
  const slot = nextStartAt + skippedSlots * intervalMs

  return { slot, skippedSlots, nextStartAt: slot + intervalMs }
}

// --- Deadlines ---------------------------------------------------------------

/**
 * Every step's deadline, fixed once at run start: step k is due at the run
 * start plus the estimates of steps 1..k. Finishing early never pulls a later
 * deadline forward.
 */
export function stepDeadlines(runStartAt: number, estimates: readonly number[]): number[] {
  let elapsed = 0
  return estimates.map((minutes) => {
    assertPositiveMinutes(minutes, 'a step estimate')
    elapsed += minutes
    return runStartAt + elapsed * MINUTE_MS
  })
}

// --- Network recovery --------------------------------------------------------

/** Why a run opened late, for the "network recovery" mark. */
export interface Recovery {
  /** How long after its scheduled start the run actually opened. */
  lateByMs: number
  /** Older slots skipped before this one. */
  skippedSlots: number
  /**
   * The step the system picked up at: the first whose deadline had not yet
   * passed when the run opened. Null when every deadline had already passed.
   */
  pickupIndex: number | null
}

/**
 * Whether a run that just opened needs a "network recovery" mark, and on
 * which step. Null when it opened on time.
 *
 * With the scaled demo clock, pass a grace period in demo time (a real minute
 * of tick lateness is an hour at scale 60).
 */
export function recoveryFor(input: {
  slot: number
  skippedSlots: number
  openedAt: number
  deadlines: readonly number[]
  graceMs?: number
}): Recovery | null {
  const { slot, skippedSlots, openedAt, deadlines } = input
  const graceMs = input.graceMs ?? DEFAULT_RECOVERY_GRACE_MS
  const lateByMs = openedAt - slot

  if (skippedSlots === 0 && lateByMs <= graceMs) return null

  const pickup = deadlines.findIndex((dueAt) => dueAt > openedAt)
  return { lateByMs, skippedSlots, pickupIndex: pickup === -1 ? null : pickup }
}

// --- Step state --------------------------------------------------------------

/** Past its deadline and not completed. At the deadline itself it is not overdue yet. */
export function isOverdue(step: StepProgress, now: number): boolean {
  return step.completedAt === null && now > step.dueAt
}

/**
 * Whether a step can be worked on: the first step always; any later step once
 * the one before it is completed or past its deadline. Overdue does not block.
 */
export function isWorkable(steps: readonly StepProgress[], index: number, now: number): boolean {
  assertIndex(steps, index)
  if (index === 0) return true
  const previous = assertIndex(steps, index - 1)
  return previous.completedAt !== null || now > previous.dueAt
}

/** The status the worker writes to `step_runs.status`, derived from timestamps. */
export function stepStatus(
  steps: readonly StepProgress[],
  index: number,
  now: number,
): StepRunStatus {
  const step = assertIndex(steps, index)
  if (step.completedAt !== null) return 'completed'
  if (isOverdue(step, now)) return 'overdue'
  return isWorkable(steps, index, now) ? 'active' : 'pending'
}

// --- Run state ---------------------------------------------------------------

/**
 * The last step decides: `completed` the moment it is done (a pass, even if
 * an earlier step was never done - see `missedSteps`), `timed_out` once its
 * deadline passes undone (a fail), otherwise `running`.
 */
export function runOutcome(steps: readonly StepProgress[], now: number): RunStatus {
  const last = lastStep(steps)
  if (last.completedAt !== null) return 'completed'
  return now > last.dueAt ? 'timed_out' : 'running'
}

/** When the run ended: its last completion, or its last deadline if it timed out. */
export function runEndedAt(steps: readonly StepProgress[], now: number): number | null {
  const outcome = runOutcome(steps, now)
  if (outcome === 'running') return null
  if (outcome === 'timed_out') return lastDueAt(steps)
  return lastStep(steps).completedAt
}

/**
 * The steps a run ended without (0-based indexes): never done when the last
 * step completed the run, or when it timed out. Empty while it is running.
 * History shows them as "missed".
 */
export function missedSteps(steps: readonly StepProgress[], now: number): number[] {
  if (runOutcome(steps, now) === 'running') return []
  return steps.flatMap((step, index) => (step.completedAt === null ? [index] : []))
}

/**
 * Whether the user may complete this step now: the run is still going, the
 * step is workable and not already done. Overdue steps can be completed late.
 */
export function canComplete(steps: readonly StepProgress[], index: number, now: number): boolean {
  const step = assertIndex(steps, index)
  return (
    runOutcome(steps, now) === 'running' &&
    step.completedAt === null &&
    isWorkable(steps, index, now)
  )
}

/**
 * The deadline the Now screen counts down to and sorts by: the earliest one
 * still ahead of an open step. While a run is running there always is one -
 * its last step is open and not yet due. Null once the run has ended.
 */
export function nextDeadline(steps: readonly StepProgress[], now: number): number | null {
  if (runOutcome(steps, now) !== 'running') return null
  return Math.min(
    ...steps
      .filter((step) => step.completedAt === null && step.dueAt >= now)
      .map((step) => step.dueAt),
  )
}

// --- The early reward --------------------------------------------------------

function assertThreshold(threshold: number): void {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new RangeError(`the early threshold must be between 0 and 1, got ${threshold}`)
  }
}

/**
 * Early: done with at least `threshold` of the step's own estimate left
 * (30% by default). On time: after that, up to and including the deadline.
 * Late: after the deadline.
 */
export function classifyCompletion(
  completedAt: number,
  dueAt: number,
  estimateMinutes: number,
  threshold: number = DEFAULT_EARLY_THRESHOLD,
): CompletionTiming {
  assertThreshold(threshold)
  if (completedAt > dueAt) return 'late'
  const earlyBy = dueAt - threshold * estimateMinutes * MINUTE_MS
  return completedAt <= earlyBy ? 'early' : 'on_time'
}

/**
 * The banked time: whole minutes left before the deadline when the step was
 * done early. Zero when on time or late. Screens may show it as hours.
 */
export function earlyMinutes(
  completedAt: number,
  dueAt: number,
  estimateMinutes: number,
  threshold: number = DEFAULT_EARLY_THRESHOLD,
): number {
  if (classifyCompletion(completedAt, dueAt, estimateMinutes, threshold) !== 'early') return 0
  return Math.floor((dueAt - completedAt) / MINUTE_MS)
}
