/**
 * Workflow setup (KAN-30, KAN-31, KAN-35, KAN-63): what the editor may save,
 * and the change log a save writes.
 *
 * The app checks a draft before sending it; the worker checks it again
 * before writing (KAN-53). Same function, so they can never disagree.
 */
import { MINUTE_MS, isRepeatIntervalValid, isShortBurst, totalEstimateMinutes } from './rules'
import type { Step, Workflow, WorkflowChange } from './types'

export const MAX_NAME_LENGTH = 60
export const MAX_STEP_TITLE_LENGTH = 60
export const MAX_TAG_LENGTH = 30

/** One step as the editor holds it. */
export interface StepDraft {
  /** The saved step's id; null for a step added in this edit. */
  id: string | null
  title: string
  estimateMinutes: number
}

/** What the editor sends to be saved: a new workflow (id null) or an edit. */
export interface WorkflowDraft {
  id: string | null
  name: string
  color: string
  icon: string
  tag: string | null
  isActive: boolean
  /** When the next run starts. For a new workflow, its first run. */
  nextStartAt: number
  loopIntervalMinutes: number
  /** In order. */
  steps: StepDraft[]
}

export type DraftProblem =
  | { field: 'name' | 'tag' | 'steps' | 'interval' | 'start'; message: string }
  | { field: 'step'; index: number; message: string }

export interface DraftCheck {
  /** Empty when the draft can be saved. */
  problems: DraftProblem[]
  totalMinutes: number
  /** Valid, but less than 12 hours between runs: ask "are you sure?" before saving. */
  shortBurst: boolean
}

/** `45 min`, `2 h`, `1 d 3 h`: for messages. */
export function describeMinutes(minutes: number): string {
  const days = Math.floor(minutes / (24 * 60))
  const hours = Math.floor((minutes % (24 * 60)) / 60)
  const mins = minutes % 60
  const parts = [days && `${days} d`, hours && `${hours} h`, mins && `${mins} min`].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : '0 min'
}

const isWholePositive = (n: number): boolean => Number.isInteger(n) && n > 0

/**
 * Whether a draft can be saved, and why not.
 *
 * `savedNextStartAt` is the saved workflow's next start, when editing: the
 * start may only be in the past if it wasn't changed.
 */
export function checkDraft(
  draft: WorkflowDraft,
  context: { now: number; savedNextStartAt?: number },
): DraftCheck {
  const problems: DraftProblem[] = []
  const name = draft.name.trim()
  if (name === '') problems.push({ field: 'name', message: 'Give the workflow a name.' })
  else if (name.length > MAX_NAME_LENGTH) {
    problems.push({ field: 'name', message: `Keep the name to ${MAX_NAME_LENGTH} characters.` })
  }

  if (draft.tag !== null) {
    const tag = draft.tag.trim()
    if (tag === '') problems.push({ field: 'tag', message: 'A tag needs a name.' })
    else if (tag.length > MAX_TAG_LENGTH) {
      problems.push({ field: 'tag', message: `Keep the tag to ${MAX_TAG_LENGTH} characters.` })
    }
  }

  if (draft.steps.length === 0) {
    problems.push({ field: 'steps', message: 'Add at least one step.' })
  }
  draft.steps.forEach((step, index) => {
    const title = step.title.trim()
    if (title === '') {
      problems.push({ field: 'step', index, message: `Give step ${index + 1} a name.` })
    } else if (title.length > MAX_STEP_TITLE_LENGTH) {
      problems.push({
        field: 'step',
        index,
        message: `Keep step ${index + 1}'s name to ${MAX_STEP_TITLE_LENGTH} characters.`,
      })
    }
    if (!isWholePositive(step.estimateMinutes)) {
      problems.push({
        field: 'step',
        index,
        message: `Step ${index + 1} needs a length of at least 1 minute.`,
      })
    }
  })

  const totalMinutes = totalEstimateMinutes(
    draft.steps.map((s) => (isWholePositive(s.estimateMinutes) ? s.estimateMinutes : 0)),
  )
  const interval = draft.loopIntervalMinutes
  if (!isWholePositive(interval)) {
    problems.push({ field: 'interval', message: 'Set how often the workflow repeats.' })
  } else if (draft.steps.length > 0 && !isRepeatIntervalValid(interval, totalMinutes)) {
    problems.push({
      field: 'interval',
      message: `It must repeat less often than it takes: more than ${describeMinutes(totalMinutes)}, so two runs never overlap.`,
    })
  }

  const startChanged = context.savedNextStartAt !== draft.nextStartAt
  if (!Number.isFinite(draft.nextStartAt)) {
    problems.push({ field: 'start', message: 'Pick when the first run starts.' })
  } else if (startChanged && draft.nextStartAt < context.now - MINUTE_MS) {
    problems.push({ field: 'start', message: "The first run can't start in the past." })
  }

  return {
    problems,
    totalMinutes,
    shortBurst:
      problems.length === 0 && isWholePositive(interval) && isShortBurst(interval, totalMinutes),
  }
}

/** A workflow and its steps (in order), as saved. */
export interface SavedWorkflow {
  workflow: Workflow
  steps: Step[]
}

export type ChangeEntry = Pick<WorkflowChange, 'kind' | 'stepId' | 'detail'>

const EDITED_FIELDS = [
  'name',
  'color',
  'icon',
  'tag',
  'loopIntervalMinutes',
  'nextStartAt',
] as const

/**
 * The change-log entries one save makes: `before` is null for a new
 * workflow. Steps are matched by id. A step counts as moved only when its
 * order relative to the other kept steps changed, so adding or removing a
 * step doesn't log every step after it as moved.
 */
export function describeChanges(before: SavedWorkflow | null, after: SavedWorkflow): ChangeEntry[] {
  const entries: ChangeEntry[] = []
  const afterSteps = [...after.steps].sort((a, b) => a.position - b.position)

  if (before === null) {
    entries.push({ kind: 'workflow_created', stepId: null, detail: { name: after.workflow.name } })
    for (const step of afterSteps) entries.push(added(step))
    return entries
  }

  for (const field of EDITED_FIELDS) {
    const from = before.workflow[field]
    const to = after.workflow[field]
    if (from !== to)
      entries.push({ kind: 'workflow_edited', stepId: null, detail: { field, from, to } })
  }
  if (before.workflow.isActive !== after.workflow.isActive) {
    entries.push({
      kind: after.workflow.isActive ? 'workflow_resumed' : 'workflow_paused',
      stepId: null,
      detail: {},
    })
  }

  const beforeSteps = [...before.steps].sort((a, b) => a.position - b.position)
  const afterIds = new Set(afterSteps.map((s) => s.id))
  const beforeById = new Map(beforeSteps.map((s) => [s.id, s]))

  for (const step of beforeSteps) {
    if (!afterIds.has(step.id)) {
      entries.push({
        kind: 'step_removed',
        stepId: step.id,
        detail: {
          title: step.title,
          estimateMinutes: step.estimateMinutes,
          position: step.position,
        },
      })
    }
  }

  // Kept steps, in their new order, by their old order: those outside the
  // longest run already in order are the ones that were moved.
  const kept = afterSteps.filter((s) => beforeById.has(s.id))
  const oldIndex = kept.map((s) => beforeSteps.findIndex((b) => b.id === s.id))
  const inPlace = longestIncreasing(oldIndex)

  afterSteps.forEach((step) => {
    const old = beforeById.get(step.id)
    if (!old) {
      entries.push(added(step))
      return
    }
    if (old.title !== step.title) {
      entries.push({
        kind: 'step_renamed',
        stepId: step.id,
        detail: { from: old.title, to: step.title },
      })
    }
    if (old.estimateMinutes !== step.estimateMinutes) {
      entries.push({
        kind: 'step_retimed',
        stepId: step.id,
        detail: { from: old.estimateMinutes, to: step.estimateMinutes },
      })
    }
    if (!inPlace.has(kept.indexOf(step))) {
      entries.push({
        kind: 'step_moved',
        stepId: step.id,
        detail: { title: step.title, from: old.position, to: step.position },
      })
    }
  })

  return entries
}

function added(step: Step): ChangeEntry {
  return {
    kind: 'step_added',
    stepId: step.id,
    detail: { title: step.title, estimateMinutes: step.estimateMinutes, position: step.position },
  }
}

/** Indexes (into `values`) of one longest strictly increasing subsequence. */
function longestIncreasing(values: readonly number[]): Set<number> {
  const length = values.map(() => 1)
  const previous = values.map(() => -1)
  let best = -1
  values.forEach((value, i) => {
    for (let j = 0; j < i; j++) {
      const prior = values[j] as number
      if (prior < value && (length[j] as number) + 1 > (length[i] as number)) {
        length[i] = (length[j] as number) + 1
        previous[i] = j
      }
    }
    if (best === -1 || (length[i] as number) > (length[best] as number)) best = i
  })
  const result = new Set<number>()
  for (let i = best; i !== -1; i = previous[i] as number) result.add(i)
  return result
}
