import {
  MINUTE_MS,
  canComplete,
  checkDraft,
  describeChanges,
  earlyMinutes,
  runOutcome,
  systemClock,
  type ChangeEntry,
  type Clock,
  type CompleteStepResult,
  type LiveState,
  type Run,
  type RejectionCode,
  type SaveWorkflowResult,
  type Step,
  type StepRun,
  type Workflow,
  type WorkflowChange,
  type WorkflowDraft,
  type WriteFailure,
  type WriteResult,
} from '@weft/shared'
import type { StateListener, StateSource } from './source'

/** The sample source, plus what it logged: for tests and QA only. */
export interface SampleSource extends StateSource {
  /** Every change-log entry written so far, oldest first (KAN-67 will read the real one). */
  changes(): WorkflowChange[]
}

/**
 * Made-up runs for development and QA. Never used by a packaged app.
 *
 * Steps last a few real minutes, laid out so that every state shows up
 * within the first couple of minutes after the app starts: early (green),
 * on time (amber), an overdue chip, banked minutes, a run that times out and
 * leaves the screen, and one that ends when you complete its steps.
 *
 * Saving, deleting and restoring workflows work too, in memory, the way the
 * worker will (KAN-53): the draft is checked again, the change log written,
 * a delete only archives, and open runs keep their own copies of their steps.
 */
export function createSampleSource(
  options: { clock?: Clock; latencyMs?: number } = {},
): SampleSource {
  const clock = options.clock ?? systemClock
  const latencyMs = options.latencyMs ?? 300
  // Everything, deleted workflows included. Subscribers get `visible(world)`.
  let world = sampleWorld(clock.now())
  const log: WorkflowChange[] = []
  const listeners = new Set<StateListener>()
  let nextId = 0
  const newId = (prefix: string): string => `${prefix}-new-${++nextId}`

  const wait = async (): Promise<void> => {
    if (latencyMs > 0) await new Promise((done) => setTimeout(done, latencyMs))
  }

  const snapshot = () => ({
    ...visible(world, clock.now()),
    changes: [...log],
    archived: world.workflows
      .filter((w) => w.deletedAt !== null)
      .map(({ id, name }) => ({ id, name })),
  })
  const publish = (): void => {
    const state = snapshot()
    for (const listener of listeners) listener.onState(state)
  }

  const record = (workflowId: string, at: number, entries: ChangeEntry[]): void => {
    for (const entry of entries) {
      log.push({ id: newId('change'), workflowId, at, ...entry })
    }
  }

  const setDeleted = (workflowId: string, deletedAt: number | null): void => {
    world = {
      ...world,
      workflows: world.workflows.map((wf) =>
        wf.id === workflowId ? { ...wf, deletedAt, updatedAt: clock.now() } : wf,
      ),
    }
  }

  return {
    kind: 'sample',
    updateSettings(value) {
      world = { ...world, settings: { ...world.settings, ...value } }
      publish()
    },
    changes: () => [...log],
    subscribe(listener) {
      listeners.add(listener)
      listener.onState(snapshot())
      listener.onConnection({ status: 'live', lastSyncAt: clock.now() })
      return () => {
        listeners.delete(listener)
      }
    },

    async completeStep(stepRunId): Promise<CompleteStepResult> {
      await wait()
      const now = clock.now()
      const target = world.stepRuns.find((sr) => sr.id === stepRunId)
      if (!target) return rejected('step-unavailable', 'That step no longer exists')

      const runSteps = world.stepRuns
        .filter((sr) => sr.runId === target.runId)
        .sort((a, b) => a.position - b.position)
      const index = runSteps.findIndex((sr) => sr.id === stepRunId)
      if (!canComplete(runSteps, index, now)) {
        return rejected(
          'step-unavailable',
          target.completedAt !== null
            ? 'That step is already done'
            : 'That step can no longer be completed: its run has ended',
        )
      }

      const saved: StepRun = {
        ...target,
        completedAt: now,
        status: 'completed',
        earlyMinutes: earlyMinutes(
          now,
          target.dueAt,
          target.estimateMinutes,
          world.settings.rewardThresholdRatio,
        ),
      }
      world = {
        ...world,
        generatedAt: now,
        stepRuns: world.stepRuns.map((sr) => (sr.id === stepRunId ? saved : sr)),
      }
      publish()
      return { ok: true, stepRun: saved }
    },

    async saveWorkflow(draft: WorkflowDraft): Promise<SaveWorkflowResult> {
      await wait()
      const now = clock.now()
      const existing =
        draft.id === null
          ? null
          : (world.workflows.find((wf) => wf.id === draft.id && wf.deletedAt === null) ?? null)
      if (draft.id !== null && !existing)
        return rejected('workflow-conflict', 'That workflow no longer exists')

      const check = checkDraft(draft, { now, savedNextStartAt: existing?.nextStartAt })
      const problem = check.problems[0]
      if (problem) return rejected('invalid-draft', problem.message)

      const workflowId = existing?.id ?? newId('wf')
      const before = existing
        ? { workflow: existing, steps: world.steps.filter((s) => s.workflowId === workflowId) }
        : null
      const keptIds = new Set(before?.steps.map((s) => s.id))
      const removed = new Set(
        log
          .filter((c) => c.workflowId === workflowId && c.kind === 'step_removed')
          .map((c) => c.stepId),
      )
      const workflow: Workflow = {
        id: workflowId,
        name: draft.name.trim(),
        color: draft.color,
        icon: draft.icon,
        tag: draft.tag === null ? null : draft.tag.trim(),
        isActive: draft.isActive,
        deletedAt: null,
        nextStartAt: draft.nextStartAt,
        loopIntervalMinutes: draft.loopIntervalMinutes,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      const steps: Step[] = draft.steps.map((s, i) => ({
        id: s.id !== null && (keptIds.has(s.id) || removed.has(s.id)) ? s.id : newId('step'),
        workflowId,
        position: i + 1,
        title: s.title.trim(),
        estimateMinutes: s.estimateMinutes,
      }))

      const entries = describeChanges(before, { workflow, steps })
      for (const entry of entries)
        if (entry.kind === 'step_added' && removed.has(entry.stepId)) entry.detail.restored = true
      record(workflowId, now, entries)
      world = {
        ...world,
        generatedAt: now,
        workflows: existing
          ? world.workflows.map((wf) => (wf.id === workflowId ? workflow : wf))
          : [...world.workflows, workflow],
        // Removed steps go; open runs keep their own copies (StepRun.title).
        steps: [...world.steps.filter((s) => s.workflowId !== workflowId), ...steps],
      }
      publish()
      return { ok: true, workflowId }
    },

    async deleteWorkflow(workflowId): Promise<WriteResult> {
      await wait()
      const target = world.workflows.find((wf) => wf.id === workflowId && wf.deletedAt === null)
      if (!target) return rejected('workflow-conflict', 'That workflow no longer exists')
      const now = clock.now()
      setDeleted(workflowId, now)
      record(workflowId, now, [
        { kind: 'workflow_deleted', stepId: null, detail: { name: target.name } },
      ])
      publish()
      return { ok: true }
    },

    async restoreWorkflow(workflowId): Promise<WriteResult> {
      await wait()
      const target = world.workflows.find((wf) => wf.id === workflowId && wf.deletedAt !== null)
      if (!target) return rejected('workflow-conflict', 'That workflow was not deleted')
      const now = clock.now()
      setDeleted(workflowId, null)
      record(workflowId, now, [
        { kind: 'workflow_restored', stepId: null, detail: { name: target.name } },
      ])
      publish()
      return { ok: true }
    },
  }
}

function rejected(code: RejectionCode, message: string): WriteFailure {
  return { ok: false, reason: 'rejected', code, message }
}

/**
 * What GET /state sends: deleted workflows are left out, unless a run of
 * theirs is still open (the Live screen still draws it).
 */
function visible(world: LiveState, now: number): LiveState {
  const openRunWorkflows = new Set(
    world.runs
      .filter((run) => {
        const progress = world.stepRuns
          .filter((sr) => sr.runId === run.id)
          .sort((a, b) => a.position - b.position)
        return progress.length > 0 && runOutcome(progress, now) === 'running'
      })
      .map((run) => run.workflowId),
  )
  const workflows = world.workflows.filter(
    (wf) => wf.deletedAt === null || openRunWorkflows.has(wf.id),
  )
  const shown = new Set(workflows.map((wf) => wf.id))
  return { ...world, workflows, steps: world.steps.filter((s) => shown.has(s.workflowId)) }
}

interface SampleRun {
  workflow: Pick<Workflow, 'id' | 'name' | 'color' | 'icon' | 'tag'>
  /** Minutes before now that the run started. */
  startedMinutesAgo: number
  /** Days before now that the workflow was created (for "Filter by" date created). */
  createdDaysAgo: number
  steps: { title: string; minutes: number; doneMinutesAgo?: number }[]
}

/** The sample runs, placed around `t0` (the moment the app starts). */
const SAMPLE_RUNS: SampleRun[] = [
  {
    // Step 1 overdue by 30 s, step 2 in its early window.
    workflow: {
      id: 'wf-reel',
      name: 'Post a reel',
      color: '#e11d48',
      icon: 'clapperboard',
      tag: 'Social media',
    },
    startedMinutesAgo: 2.5,
    createdDaysAgo: 30,
    steps: [
      { title: 'Film', minutes: 2 },
      { title: 'Edit', minutes: 3 },
      { title: 'Caption', minutes: 2 },
      { title: 'Publish', minutes: 3 },
    ],
  },
  {
    // Green now, amber in ~12 s, overdue in 30 s.
    workflow: { id: 'wf-news', name: 'Newsletter', color: '#0ea5e9', icon: 'mail', tag: 'Email' },
    startedMinutesAgo: 0.5,
    createdDaysAgo: 60,
    steps: [
      { title: 'Draft', minutes: 1 },
      { title: 'Send', minutes: 4 },
    ],
  },
  {
    // Step 1 done early (2 min banked), step 2 amber; times out in 1 minute.
    workflow: {
      id: 'wf-restock',
      name: 'Restock post',
      color: '#8b5cf6',
      icon: 'package',
      tag: 'Social media',
    },
    startedMinutesAgo: 6,
    createdDaysAgo: 12,
    steps: [
      { title: 'Shoot', minutes: 3, doneMinutesAgo: 5 },
      { title: 'Post', minutes: 4 },
    ],
  },
  {
    // Long and calm, at the bottom of the list.
    workflow: {
      id: 'wf-lookbook',
      name: 'Weekly lookbook',
      color: '#f97316',
      icon: 'shirt',
      tag: 'Social media',
    },
    startedMinutesAgo: 0,
    createdDaysAgo: 3,
    steps: [
      { title: 'Pick outfits', minutes: 8 },
      { title: 'Photograph', minutes: 12 },
    ],
  },
]

function sampleWorld(t0: number): LiveState {
  const DAY_MS = 24 * 60 * MINUTE_MS
  const workflows: Workflow[] = []
  const steps: Step[] = []
  const runs: Run[] = []
  const stepRuns: StepRun[] = []

  for (const sample of SAMPLE_RUNS) {
    const start = t0 - sample.startedMinutesAgo * MINUTE_MS
    const totalMinutes = sample.steps.reduce((sum, s) => sum + s.minutes, 0)
    const created = t0 - sample.createdDaysAgo * DAY_MS
    workflows.push({
      ...sample.workflow,
      loopIntervalMinutes: totalMinutes + 60,
      nextStartAt: start + (totalMinutes + 60) * MINUTE_MS,
      isActive: true,
      deletedAt: null,
      createdAt: created,
      updatedAt: created,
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
        title: s.title,
        estimateMinutes: s.minutes,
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
    icon: 'chart-column',
    tag: null,
    loopIntervalMinutes: 7 * 24 * 60,
    nextStartAt: t0 + 90 * MINUTE_MS,
    isActive: true,
    deletedAt: null,
    createdAt: t0 - 90 * DAY_MS,
    updatedAt: t0 - 90 * DAY_MS,
  })
  steps.push(
    {
      id: 'wf-stats-step-1',
      workflowId: 'wf-stats',
      position: 1,
      title: 'Export numbers',
      estimateMinutes: 15,
    },
    {
      id: 'wf-stats-step-2',
      workflowId: 'wf-stats',
      position: 2,
      title: 'Write summary',
      estimateMinutes: 30,
    },
  )

  // Paused: keeps its setup, starts no runs.
  workflows.push({
    id: 'wf-giveaway',
    name: 'Monthly giveaway',
    color: '#16a34a',
    icon: 'gift',
    tag: 'Promotions',
    loopIntervalMinutes: 30 * 24 * 60,
    nextStartAt: t0 + 10 * DAY_MS,
    isActive: false,
    deletedAt: null,
    createdAt: t0 - 45 * DAY_MS,
    updatedAt: t0 - 45 * DAY_MS,
  })
  steps.push(
    {
      id: 'wf-giveaway-step-1',
      workflowId: 'wf-giveaway',
      position: 1,
      title: 'Announce',
      estimateMinutes: 20,
    },
    {
      id: 'wf-giveaway-step-2',
      workflowId: 'wf-giveaway',
      position: 2,
      title: 'Pick winner',
      estimateMinutes: 10,
    },
    {
      id: 'wf-giveaway-step-3',
      workflowId: 'wf-giveaway',
      position: 3,
      title: 'Ship prize',
      estimateMinutes: 45,
    },
  )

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
