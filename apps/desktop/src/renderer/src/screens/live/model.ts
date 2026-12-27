/**
 * What the Live workflows screen shows, worked out from a snapshot and the
 * current time. Pure: no React, no clock of its own.
 *
 * Every rule comes from the shared engine, the same functions the worker
 * runs, so the screen and the worker can never disagree. The screen decides
 * nothing; it only reads timestamps the worker wrote.
 */
import {
  MINUTE_MS,
  canComplete,
  classifyCompletion,
  earlyMinutes,
  isOverdue,
  nextDeadline,
  runOutcome,
  type LiveState,
  type Step,
  type StepProgress,
  type StepRun,
  type CompletionTiming,
} from '@weft/shared'

/** What finishing the current step right now would count as. Drives the ring colour. */
export type Cue = 'early' | 'on_time'

/** The ring on the collapsed row: the current step's countdown. */
export interface CurrentStep {
  stepRunId: string
  title: string
  /** 1-based. */
  position: number
  remainingMs: number
  /** Share of the step's own time still left, 0..1. */
  fractionLeft: number
  cue: Cue
}

/**
 * done     - completed (when, and early / on time / late)
 * current  - the step being counted down: the first not done whose deadline is still ahead
 * overdue  - past its deadline, not done; can still be done, without reward, until the run ends
 * locked   - not workable yet: the step before it is neither done nor past its deadline
 */
export type StepState = 'done' | 'current' | 'overdue' | 'locked'

/** One step in a run's dropdown, with everything its details panel shows. */
export interface StepLine {
  stepRunId: string
  title: string
  /** 1-based. */
  position: number
  state: StepState
  estimateMinutes: number
  dueAt: number
  completedAt: number | null
  /** How a done step went. Null until done. */
  timing: CompletionTiming | null
  /** Minutes banked by a step done early. */
  bankedMinutes: number
  /** Time to the deadline; negative once overdue. */
  remainingMs: number
  /** Done at or before this counts as early. */
  earlyUntil: number
  /** A locked step opens once the step before it passes this deadline (or is done). */
  opensAt: number | null
  previousTitle: string | null
  canComplete: boolean
  /** The last step: doing it ends the run. */
  isLast: boolean
  /** For the last step: the other steps never done, which doing it now would leave missed. */
  wouldMiss: string[]
}

export interface LiveRow {
  runId: string
  workflowName: string
  color: string
  stepCount: number
  current: CurrentStep
  /** Every step, in order. */
  steps: StepLine[]
  overdueCount: number
  bankedMinutes: number
  /** When the run ends on its own: its last deadline. */
  endsAt: number
  /** Nearest deadline: the sort order. */
  sortKey: number
}

interface Line {
  stepRun: StepRun
  /** The run's own copy of its step, taken when the run opened. */
  step: Pick<Step, 'title' | 'estimateMinutes'>
}

/**
 * The open runs, nearest deadline first. A run drops out the moment it ends.
 * Steps are read from the run's own copies, so editing a workflow never
 * changes a run already open.
 */
export function buildRows(state: LiveState, now: number): LiveRow[] {
  const threshold = state.settings.rewardThresholdRatio
  const workflowsById = new Map(state.workflows.map((wf) => [wf.id, wf]))

  const rows: LiveRow[] = []
  for (const run of state.runs) {
    const workflow = workflowsById.get(run.workflowId)
    const lines: Line[] = state.stepRuns
      .filter((sr) => sr.runId === run.id)
      .sort((a, b) => a.position - b.position)
      .map((stepRun) => ({
        stepRun,
        step: { title: stepRun.title, estimateMinutes: stepRun.estimateMinutes },
      }))
    if (!workflow || lines.length === 0) continue

    const progress: StepProgress[] = lines.map(({ stepRun }) => ({
      dueAt: stepRun.dueAt,
      completedAt: stepRun.completedAt,
    }))
    if (runOutcome(progress, now) !== 'running') continue

    // While running there is always one: the last step is open and not yet due.
    const currentIndex = lines.findIndex(
      ({ stepRun }) => stepRun.completedAt === null && stepRun.dueAt >= now,
    )
    const currentLine = lines[currentIndex]
    if (!currentLine) continue

    const steps = lines.map((line, index) =>
      toStepLine(line, index, lines, progress, currentIndex, now, threshold),
    )
    const endsAt = Math.max(...progress.map((p) => p.dueAt))

    rows.push({
      runId: run.id,
      workflowName: workflow.name,
      color: workflow.color,
      stepCount: lines.length,
      current: toCurrent(currentLine, now, threshold),
      steps,
      overdueCount: steps.filter((s) => s.state === 'overdue').length,
      bankedMinutes: steps.reduce((sum, s) => sum + s.bankedMinutes, 0),
      endsAt,
      sortKey: nextDeadline(progress, now) ?? endsAt,
    })
  }

  return rows.sort((a, b) => a.sortKey - b.sortKey || a.workflowName.localeCompare(b.workflowName))
}

function toCurrent({ stepRun, step }: Line, now: number, threshold: number): CurrentStep {
  const remainingMs = stepRun.dueAt - now
  return {
    stepRunId: stepRun.id,
    title: step.title,
    position: stepRun.position,
    remainingMs,
    fractionLeft: Math.min(1, Math.max(0, remainingMs / (step.estimateMinutes * MINUTE_MS))),
    // Still ahead of its deadline, so this is never 'late'.
    cue: classifyCompletion(now, stepRun.dueAt, step.estimateMinutes, threshold) as Cue,
  }
}

function toStepLine(
  { stepRun, step }: Line,
  index: number,
  lines: readonly Line[],
  progress: readonly StepProgress[],
  currentIndex: number,
  now: number,
  threshold: number,
): StepLine {
  const done = stepRun.completedAt !== null
  const state: StepState = done
    ? 'done'
    : isOverdue(stepRun, now)
      ? 'overdue'
      : index === currentIndex
        ? 'current'
        : 'locked'
  const previous = lines[index - 1]
  const isLast = index === lines.length - 1

  return {
    stepRunId: stepRun.id,
    title: step.title,
    position: stepRun.position,
    state,
    estimateMinutes: step.estimateMinutes,
    dueAt: stepRun.dueAt,
    completedAt: stepRun.completedAt,
    timing:
      stepRun.completedAt === null
        ? null
        : classifyCompletion(stepRun.completedAt, stepRun.dueAt, step.estimateMinutes, threshold),
    bankedMinutes:
      stepRun.completedAt === null
        ? 0
        : earlyMinutes(stepRun.completedAt, stepRun.dueAt, step.estimateMinutes, threshold),
    remainingMs: stepRun.dueAt - now,
    earlyUntil: stepRun.dueAt - threshold * step.estimateMinutes * MINUTE_MS,
    opensAt: state === 'locked' && previous ? previous.stepRun.dueAt : null,
    previousTitle: previous ? previous.step.title : null,
    canComplete: canComplete(progress, index, now),
    isLast,
    wouldMiss: isLast
      ? lines
          .filter((line, i) => i !== index && line.stepRun.completedAt === null)
          .map((line) => line.step.title)
      : [],
  }
}

/** The soonest active workflow still to start, for the empty screen. */
export function nextStart(
  state: LiveState,
  now: number,
): { workflowName: string; inMs: number } | null {
  const upcoming = state.workflows
    .filter((wf) => wf.isActive && wf.nextStartAt > now)
    .sort((a, b) => a.nextStartAt - b.nextStartAt)[0]
  return upcoming ? { workflowName: upcoming.name, inMs: upcoming.nextStartAt - now } : null
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/**
 * Time left, compact enough for the ring:
 * `2h05` above an hour, `42m` above a minute, `0:45` in the last minute.
 * Overdue (negative) reads the same with a minus: `-25m`.
 */
export function formatCountdown(ms: number): string {
  if (ms < 0) return `-${formatCountdown(-ms)}`
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds >= 3600) {
    return `${Math.floor(totalSeconds / 3600)}h${pad2(Math.floor((totalSeconds % 3600) / 60))}`
  }
  if (totalSeconds >= 60) return `${Math.floor(totalSeconds / 60)}m`
  return `0:${pad2(totalSeconds)}`
}

/** `3 min`, or `1h30` from an hour up. */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)}h${pad2(minutes % 60)}`
}

/** `+12 min banked`, or `+1h05 banked` from an hour up. */
export function formatBanked(minutes: number): string {
  return `+${formatMinutes(minutes)} banked`
}

const clockTime = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** A time of day, 24-hour (`14:05`). The 12/24-hour setting arrives with KAN-49. */
export function formatClockTime(ms: number): string {
  return clockTime.format(ms)
}
