/**
 * What the Workflow setup screen shows (KAN-30, KAN-32, KAN-33), worked out
 * from a snapshot. Pure: no React, no clock of its own.
 */
import {
  MINUTE_MS,
  describeMinutes,
  runOutcome,
  totalEstimateMinutes,
  type LiveState,
  type Step,
  type Workflow,
  type WorkflowDraft,
} from '@weft/shared'
import { DEFAULT_ICON, firstUnusedSwatch } from './catalog'

// --- Rows ----------------------------------------------------------------------

export interface SetupRow {
  workflow: Workflow
  /** In order. */
  steps: Step[]
  totalMinutes: number
  /** A run of it is open now: an edit applies from the next run. */
  hasOpenRun: boolean
}

/** Every workflow not deleted, with its steps. */
export function buildSetupRows(state: LiveState, now: number): SetupRow[] {
  const open = new Set(
    state.runs
      .filter((run) => {
        const progress = state.stepRuns
          .filter((sr) => sr.runId === run.id)
          .sort((a, b) => a.position - b.position)
        return progress.length > 0 && runOutcome(progress, now) === 'running'
      })
      .map((run) => run.workflowId),
  )
  return state.workflows
    .filter((wf) => wf.deletedAt === null)
    .map((workflow) => {
      const steps = state.steps
        .filter((s) => s.workflowId === workflow.id)
        .sort((a, b) => a.position - b.position)
      return {
        workflow,
        steps,
        totalMinutes: totalEstimateMinutes(steps.map((s) => s.estimateMinutes)),
        hasOpenRun: open.has(workflow.id),
      }
    })
}

// --- "Filter by" (KAN-32): six orders ------------------------------------------

export type SortId =
  'next_asc' | 'next_desc' | 'created_desc' | 'created_asc' | 'steps_desc' | 'steps_asc'

export const SORTS: readonly { id: SortId; label: string }[] = [
  { id: 'next_asc', label: 'Next start: soonest first' },
  { id: 'next_desc', label: 'Next start: latest first' },
  { id: 'created_desc', label: 'Date created: newest first' },
  { id: 'created_asc', label: 'Date created: oldest first' },
  { id: 'steps_desc', label: 'Steps: most first' },
  { id: 'steps_asc', label: 'Steps: fewest first' },
]

export const DEFAULT_SORT: SortId = 'next_asc'

const COMPARE: Record<SortId, (a: SetupRow, b: SetupRow) => number> = {
  next_asc: (a, b) => a.workflow.nextStartAt - b.workflow.nextStartAt,
  next_desc: (a, b) => b.workflow.nextStartAt - a.workflow.nextStartAt,
  created_desc: (a, b) => b.workflow.createdAt - a.workflow.createdAt,
  created_asc: (a, b) => a.workflow.createdAt - b.workflow.createdAt,
  steps_desc: (a, b) => b.steps.length - a.steps.length,
  steps_asc: (a, b) => a.steps.length - b.steps.length,
}

/** Active workflows by the chosen order, then paused ones in the same order. Ties by name. */
export function sortRows(rows: readonly SetupRow[], sort: SortId): SetupRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(!a.workflow.isActive) - Number(!b.workflow.isActive) ||
      COMPARE[sort](a, b) ||
      a.workflow.name.localeCompare(b.workflow.name),
  )
}

// --- Search (KAN-33) ---------------------------------------------------------------

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Whether two words are at most one edit apart: a wrong, missing, extra or swapped letter. */
export function oneSlipApart(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) {
    const diffs: number[] = []
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs.push(i)
    if (diffs.length === 1) return true
    // Two neighbouring letters swapped.
    const [i, j] = diffs
    return (
      diffs.length === 2 &&
      j === (i as number) + 1 &&
      a[i as number] === b[j] &&
      a[j] === b[i as number]
    )
  }
  // One letter missing from the shorter word.
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  for (let i = 0; i < long.length; i++) {
    if (long.slice(0, i) + long.slice(i + 1) === short) return true
  }
  return false
}

/**
 * Whether a workflow name matches what was typed. Exact or partial first
 * ("now" finds "Workflow now"); then every typed word must match a word of
 * the name, allowing one slip in words of 4 letters or more ("newsleter"
 * finds "Newsletter").
 */
export function matchesSearch(name: string, query: string): boolean {
  const typed = normalize(query).trim()
  if (typed === '') return true
  const target = normalize(name)
  if (target.includes(typed)) return true

  const nameWords = target.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return typed
    .split(/\s+/)
    .every((word) =>
      nameWords.some(
        (nameWord) =>
          nameWord.includes(word) ||
          (word.length >= 4 &&
            [nameWord, ...[-1, 0, 1].map((d) => nameWord.slice(0, word.length + d))].some((part) =>
              oneSlipApart(word, part),
            )),
      ),
    )
}

// --- Tags (KAN-63) -----------------------------------------------------------------

/** Every tag in use, A to Z. Tags exist only on workflows; there is no separate list. */
export function tagsIn(workflows: readonly Workflow[]): string[] {
  const tags = new Set(workflows.flatMap((wf) => (wf.tag === null ? [] : [wf.tag])))
  return [...tags].sort((a, b) => a.localeCompare(b))
}

// --- Words for the rows ------------------------------------------------------------

const DAY_MS = 24 * 60 * MINUTE_MS
const time = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const dayMonth = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "today 14:00", "tomorrow 09:00", "Mon 14:00" within the week, else "3 Jan". */
export function formatNextStart(at: number, now: number): string {
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY_MS)
  if (days <= 0) return `today ${time.format(at)}`
  if (days === 1) return `tomorrow ${time.format(at)}`
  if (days < 7) return `${weekday.format(at)} ${time.format(at)}`
  return dayMonth.format(at)
}

/** "every 1 d", "every 2 h". */
export function formatEvery(minutes: number): string {
  return `every ${describeMinutes(minutes)}`
}

// --- The editor's fields -------------------------------------------------------------

/** The next full hour after `now`: a new workflow's default first run. */
export function nextFullHour(now: number): number {
  const d = new Date(now)
  d.setMinutes(0, 0, 0)
  return d.getTime() + 60 * MINUTE_MS
}

/** Whole minutes into "h" and "min" parts. */
export function toHoursMinutes(minutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}

/** Whole minutes into "days" and "hours" parts (the repeat interval is whole hours). */
export function toDaysHours(minutes: number): { days: number; hours: number } {
  const hours = Math.floor(minutes / 60)
  return { days: Math.floor(hours / 24), hours: hours % 24 }
}

/** A number field's text as a whole number; empty counts as 0, anything else as NaN. */
export function parseWhole(text: string): number {
  const trimmed = text.trim()
  if (trimmed === '') return 0
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** For `<input type="date">`, in local time: "2026-12-22". */
export function toDateInput(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** For `<input type="time">`, in local time: "14:00". */
export function toTimeInput(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** Back from the two inputs to a timestamp; NaN when either is empty or invalid. */
export function fromDateTimeInputs(date: string, timeOfDay: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(timeOfDay)) return Number.NaN
  return new Date(`${date}T${timeOfDay}`).getTime()
}

// --- Steps while editing --------------------------------------------------------------

/** One step while editing. Hours and minutes stay text so a field can be cleared. */
export interface EditorStep {
  /** Stable while editing: the drag-and-drop id and React key. */
  key: string
  /** The saved step's id; null for a step added in this edit. */
  id: string | null
  title: string
  hours: string
  minutes: string
}

/** A step removed in the editor, kept for its Undo line until the workflow is saved. */
export interface RemovedStep {
  step: EditorStep
  index: number
}

/** A step's length in minutes from its two fields; NaN when one isn't a whole number. */
export function stepMinutes(step: EditorStep): number {
  return parseWhole(step.hours) * 60 + parseWhole(step.minutes)
}

/** The steps with the one at `fromKey` moved to where `toKey` is (a drag and drop). */
export function moveStep(steps: EditorStep[], fromKey: string, toKey: string): EditorStep[] {
  const from = steps.findIndex((s) => s.key === fromKey)
  const to = steps.findIndex((s) => s.key === toKey)
  if (from === -1 || to === -1 || from === to) return steps
  const next = [...steps]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved as EditorStep)
  return next
}

// --- Drafts -------------------------------------------------------------------------

/** The editor's starting point for an existing workflow. */
export function draftFrom(row: SetupRow): WorkflowDraft {
  const { workflow } = row
  return {
    id: workflow.id,
    name: workflow.name,
    color: workflow.color,
    icon: workflow.icon,
    tag: workflow.tag,
    isActive: workflow.isActive,
    nextStartAt: workflow.nextStartAt,
    loopIntervalMinutes: workflow.loopIntervalMinutes,
    steps: row.steps.map((s) => ({ id: s.id, title: s.title, estimateMinutes: s.estimateMinutes })),
  }
}

/**
 * A new workflow: the first colour no workflow uses yet, the calendar icon,
 * first run at the next full hour, and no repeat interval until one is set.
 */
export function newDraft(now: number, workflows: readonly Workflow[]): WorkflowDraft {
  return {
    id: null,
    name: '',
    color: firstUnusedSwatch(workflows.map((wf) => wf.color)),
    icon: DEFAULT_ICON,
    tag: null,
    isActive: true,
    nextStartAt: nextFullHour(now),
    loopIntervalMinutes: 0,
    steps: [],
  }
}
