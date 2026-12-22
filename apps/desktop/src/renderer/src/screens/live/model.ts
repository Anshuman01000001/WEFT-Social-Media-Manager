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
} from '@weft/shared'

/** What finishing the current step right now would count as. Drives the ring colour. */
export type Cue = 'early' | 'on_time'

export interface CurrentStep {
  stepRunId: string
  title: string
  /** 1-based. */
  position: number
  dueAt: number
  estimateMinutes: number
  remainingMs: number
  /** Share of the step's own time still left, 0..1. The ring. */
  fractionLeft: number
  cue: Cue
  canComplete: boolean
}

export interface OverdueChip {
  stepRunId: string
  title: string
  position: number
  overdueMs: number
}

export interface LiveRow {
  runId: string
  workflowName: string
  color: string
  stepCount: number
  /**
   * The step being counted down: the first one not done whose deadline is
   * still ahead. Null when only overdue steps are left.
   */
  current: CurrentStep | null
  /** Overdue steps, oldest first. They can still be completed, without reward. */
  overdue: OverdueChip[]
  bankedMinutes: number
  /** Time until the run ends on its own (its last deadline). */
  runEndsInMs: number
  /** Nearest deadline: the sort order. */
  sortKey: number
}

interface StepLine {
  stepRun: StepRun
  step: Step
}

/** The open runs, nearest deadline first. A run drops out the moment it ends. */
export function buildRows(state: LiveState, now: number): LiveRow[] {
  const threshold = state.settings.rewardThresholdRatio
  const stepsById = new Map(state.steps.map((step) => [step.id, step]))
  const workflowsById = new Map(state.workflows.map((wf) => [wf.id, wf]))

  const rows: LiveRow[] = []
  for (const run of state.runs) {
    const workflow = workflowsById.get(run.workflowId)
    const lines: StepLine[] = state.stepRuns
      .filter((sr) => sr.runId === run.id)
      .sort((a, b) => a.position - b.position)
      .flatMap((stepRun) => {
        const step = stepsById.get(stepRun.stepId)
        return step ? [{ stepRun, step }] : []
      })
    if (!workflow || lines.length === 0) continue

    const progress: StepProgress[] = lines.map(({ stepRun }) => ({
      dueAt: stepRun.dueAt,
      completedAt: stepRun.completedAt,
    }))
    if (runOutcome(progress, now) !== 'running') continue

    const currentIndex = lines.findIndex(
      ({ stepRun }) => stepRun.completedAt === null && stepRun.dueAt >= now,
    )
    const currentLine = lines[currentIndex]
    const lastDueAt = Math.max(...progress.map((p) => p.dueAt))

    rows.push({
      runId: run.id,
      workflowName: workflow.name,
      color: workflow.color,
      stepCount: lines.length,
      current: currentLine
        ? toCurrent(currentLine, canComplete(progress, currentIndex, now), now, threshold)
        : null,
      overdue: lines
        .filter(({ stepRun }) => isOverdue(stepRun, now))
        .map(({ stepRun, step }) => ({
          stepRunId: stepRun.id,
          title: step.title,
          position: stepRun.position,
          overdueMs: now - stepRun.dueAt,
        })),
      bankedMinutes: lines.reduce(
        (sum, { stepRun, step }) =>
          stepRun.completedAt === null
            ? sum
            : sum +
              earlyMinutes(stepRun.completedAt, stepRun.dueAt, step.estimateMinutes, threshold),
        0,
      ),
      runEndsInMs: lastDueAt - now,
      sortKey: nextDeadline(progress, now) ?? lastDueAt,
    })
  }

  return rows.sort((a, b) => a.sortKey - b.sortKey || a.workflowName.localeCompare(b.workflowName))
}

function toCurrent(
  { stepRun, step }: StepLine,
  completable: boolean,
  now: number,
  threshold: number,
): CurrentStep {
  const remainingMs = stepRun.dueAt - now
  const stepMs = step.estimateMinutes * MINUTE_MS
  return {
    stepRunId: stepRun.id,
    title: step.title,
    position: stepRun.position,
    dueAt: stepRun.dueAt,
    estimateMinutes: step.estimateMinutes,
    remainingMs,
    fractionLeft: Math.min(1, Math.max(0, remainingMs / stepMs)),
    // Still ahead of its deadline, so this is never 'late'.
    cue: classifyCompletion(now, stepRun.dueAt, step.estimateMinutes, threshold) as Cue,
    canComplete: completable,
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

/** `+12 min banked`, or `+1h05 banked` from an hour up. */
export function formatBanked(minutes: number): string {
  if (minutes < 60) return `+${minutes} min banked`
  return `+${Math.floor(minutes / 60)}h${pad2(minutes % 60)} banked`
}
