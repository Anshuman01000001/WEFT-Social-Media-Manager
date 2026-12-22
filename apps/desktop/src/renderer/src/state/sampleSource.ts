import {
  MINUTE_MS,
  canComplete,
  earlyMinutes,
  systemClock,
  type Clock,
  type CompleteStepResult,
  type LiveState,
  type Run,
  type Step,
  type StepRun,
  type Workflow,
} from '@weft/shared'
import type { StateListener, StateSource } from './source'

/**
 * Made-up runs for development and QA. Never used by a packaged app.
 *
 * Steps last a few real minutes, laid out so that every state shows up
 * within the first couple of minutes after the app starts: early (green),
 * on time (amber), an overdue chip, banked minutes, a run that times out and
 * leaves the screen, and one that ends when you complete its steps.
 */
export function createSampleSource(
  options: { clock?: Clock; latencyMs?: number } = {},
): StateSource {
  const clock = options.clock ?? systemClock
  const latencyMs = options.latencyMs ?? 300
  let state = sampleWorld(clock.now())
  const listeners = new Set<StateListener>()

  const publish = (): void => {
    for (const listener of listeners) listener.onState(state)
  }

  return {
    kind: 'sample',
    subscribe(listener) {
      listeners.add(listener)
      listener.onState(state)
      listener.onConnection({ status: 'live', lastSyncAt: clock.now() })
      return () => {
        listeners.delete(listener)
      }
    },
    async completeStep(stepRunId): Promise<CompleteStepResult> {
      if (latencyMs > 0) await new Promise((done) => setTimeout(done, latencyMs))
      const now = clock.now()
      const target = state.stepRuns.find((sr) => sr.id === stepRunId)
      if (!target) return rejected('That step no longer exists')

      const runSteps = state.stepRuns
        .filter((sr) => sr.runId === target.runId)
        .sort((a, b) => a.position - b.position)
      const index = runSteps.findIndex((sr) => sr.id === stepRunId)
      if (!canComplete(runSteps, index, now)) {
        return rejected(
          target.completedAt !== null
            ? 'That step is already done'
            : 'That step can no longer be completed: its run has ended',
        )
      }

      const estimate = state.steps.find((s) => s.id === target.stepId)?.estimateMinutes ?? 0
      const saved: StepRun = {
        ...target,
        completedAt: now,
        status: 'completed',
        earlyMinutes: earlyMinutes(
          now,
          target.dueAt,
          estimate,
          state.settings.rewardThresholdRatio,
        ),
      }
      state = {
        ...state,
        generatedAt: now,
        stepRuns: state.stepRuns.map((sr) => (sr.id === stepRunId ? saved : sr)),
      }
      publish()
      return { ok: true, stepRun: saved }
    },
  }
}

function rejected(message: string): CompleteStepResult {
  return { ok: false, reason: 'rejected', message }
}

interface SampleRun {
  workflow: Pick<Workflow, 'id' | 'name' | 'color'>
  /** Minutes before now that the run started. */
  startedMinutesAgo: number
  steps: { title: string; minutes: number; doneMinutesAgo?: number }[]
}

/** The sample runs, placed around `t0` (the moment the app starts). */
const SAMPLE_RUNS: SampleRun[] = [
  {
    // Step 1 overdue by 30 s, step 2 in its early window.
    workflow: { id: 'wf-reel', name: 'Post a reel', color: '#e11d48' },
    startedMinutesAgo: 2.5,
    steps: [
      { title: 'Film', minutes: 2 },
      { title: 'Edit', minutes: 3 },
      { title: 'Caption', minutes: 2 },
      { title: 'Publish', minutes: 3 },
    ],
  },
  {
    // Green now, amber in ~12 s, overdue in 30 s.
    workflow: { id: 'wf-news', name: 'Newsletter', color: '#0ea5e9' },
    startedMinutesAgo: 0.5,
    steps: [
      { title: 'Draft', minutes: 1 },
      { title: 'Send', minutes: 4 },
    ],
  },
  {
    // Step 1 done early (2 min banked), step 2 amber; times out in 1 minute.
    workflow: { id: 'wf-restock', name: 'Restock post', color: '#8b5cf6' },
    startedMinutesAgo: 6,
    steps: [
      { title: 'Shoot', minutes: 3, doneMinutesAgo: 5 },
      { title: 'Post', minutes: 4 },
    ],
  },
  {
    // Long and calm, at the bottom of the list.
    workflow: { id: 'wf-lookbook', name: 'Weekly lookbook', color: '#f97316' },
    startedMinutesAgo: 0,
    steps: [
      { title: 'Pick outfits', minutes: 8 },
      { title: 'Photograph', minutes: 12 },
    ],
  },
]

function sampleWorld(t0: number): LiveState {
  const workflows: Workflow[] = []
  const steps: Step[] = []
  const runs: Run[] = []
  const stepRuns: StepRun[] = []

  for (const sample of SAMPLE_RUNS) {
    const start = t0 - sample.startedMinutesAgo * MINUTE_MS
    const totalMinutes = sample.steps.reduce((sum, s) => sum + s.minutes, 0)
    workflows.push({
      ...sample.workflow,
      icon: '',
      loopIntervalMinutes: totalMinutes + 60,
      nextStartAt: start + (totalMinutes + 60) * MINUTE_MS,
      isActive: true,
      createdAt: t0,
      updatedAt: t0,
    })
    const runId = `run-${sample.workflow.id}`
    runs.push({
      id: runId,
      workflowId: sample.workflow.id,
      scheduledStartAt: start,
      startedAt: start,
      endedAt: null,
      status: 'running',
      recoveredLateMs: null,
      skippedSlots: null,
      pickupPosition: null,
    })
    let dueAt = start
    sample.steps.forEach((s, i) => {
      const stepId = `${sample.workflow.id}-step-${i + 1}`
      dueAt += s.minutes * MINUTE_MS
      const completedAt = s.doneMinutesAgo === undefined ? null : t0 - s.doneMinutesAgo * MINUTE_MS
      steps.push({
        id: stepId,
        workflowId: sample.workflow.id,
        position: i + 1,
        title: s.title,
        estimateMinutes: s.minutes,
      })
      stepRuns.push({
        id: `${runId}-step-${i + 1}`,
        runId,
        stepId,
        position: i + 1,
        dueAt,
        activatedAt: null,
        completedAt,
        status: completedAt === null ? 'pending' : 'completed',
        earlyMinutes: completedAt === null ? 0 : earlyMinutes(completedAt, dueAt, s.minutes),
      })
    })
  }

  // Active, but no run yet: the empty screen shows it as "next".
  workflows.push({
    id: 'wf-stats',
    name: 'Stats check',
    color: '#64748b',
    icon: '',
    loopIntervalMinutes: 7 * 24 * 60,
    nextStartAt: t0 + 90 * MINUTE_MS,
    isActive: true,
    createdAt: t0,
    updatedAt: t0,
  })

  return {
    clock: { scale: 1, origin: 0 },
    generatedAt: t0,
    workflows,
    steps,
    runs,
    stepRuns,
    settings: { recipientEmail: '', rewardThresholdRatio: 0.3, launchAtLogin: false },
  }
}
