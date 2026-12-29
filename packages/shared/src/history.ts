/**
 * The history budget and the cleanup that keeps to it (KAN-68, KAN-69).
 *
 * Pure functions only, like the rest of this package: no SQL, no Electron and
 * no wall-clock reads. The caller passes `now`, read from an injected
 * `Clock`. The worker uses these to decide what a cleanup pass would remove
 * and how much it would free; the app uses the same numbers to show the
 * budget and the preview, so the two can never disagree.
 *
 * Units: timestamps are UTC epoch milliseconds; sizes are bytes; day counts
 * are whole days.
 */

/** The history may not grow past this. Fixed, not user-adjustable (KAN-69). */
export const HISTORY_BUDGET_BYTES = 100 * 1024 * 1024

/** How much one cleanup pass frees (KAN-68). */
export const CLEANUP_PASS_BYTES = 10 * 1024 * 1024

/** Where the first warning goes: at 80% of the budget. */
export const BUDGET_WARNING_RATIO = 0.8

/** Where the second warning goes: at 90%. */
export const BUDGET_CRITICAL_RATIO = 0.9

/** How many days after a deletion a workflow counts as deleted "a long time" ago. */
export const LONG_AGO_MIN_DAYS = 30
export const LONG_AGO_MAX_DAYS = 180
export const DEFAULT_LONG_AGO_DAYS = 90

/** One minute, in milliseconds. */
const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS

/**
 * The three groups a cleanup pass takes from, in the order it takes them
 * (KAN-68). The order itself is a setting (KAN-69); this is the default.
 */
export type CleanupGroup =
  /** Workflows deleted "a long time" ago. */
  | 'deleted-long-ago'
  /** Workflows deleted more recently. */
  | 'deleted'
  /** The oldest records of workflows that are still active. */
  | 'active'

export const DEFAULT_CLEANUP_ORDER: readonly CleanupGroup[] = [
  'deleted-long-ago',
  'deleted',
  'active',
]

export const CLEANUP_GROUPS: readonly CleanupGroup[] = DEFAULT_CLEANUP_ORDER

/** The settings the cleanup takes its orders from (KAN-69). */
export interface HistoryRetention {
  /** Days after a deletion before a workflow counts as deleted "a long time" ago. */
  longAgoDays: number
  /** The groups, in the order a pass takes them. */
  cleanupOrder: CleanupGroup[]
  /** Workflows whose history automatic cleanup never removes. */
  protectedWorkflowIds: string[]
}

export const DEFAULT_RETENTION: HistoryRetention = {
  longAgoDays: DEFAULT_LONG_AGO_DAYS,
  cleanupOrder: [...DEFAULT_CLEANUP_ORDER],
  protectedWorkflowIds: [],
}

/** Whether "a long time" is a number of days the setting accepts. */
export function isLongAgoDaysValid(days: number): boolean {
  return Number.isInteger(days) && days >= LONG_AGO_MIN_DAYS && days <= LONG_AGO_MAX_DAYS
}

/** Whether the given order names every group exactly once. */
export function isCleanupOrderValid(order: unknown): order is CleanupGroup[] {
  if (!Array.isArray(order) || order.length !== CLEANUP_GROUPS.length) return false
  return CLEANUP_GROUPS.every((group) => order.filter((g) => g === group).length === 1)
}

/** How full the history is, against the budget. */
export type BudgetState = 'under' | 'warning' | 'critical' | 'full'

/** The budget as it stands: the size, the state and the settings (KAN-69). */
export interface HistoryStatus {
  /** The fixed limit. */
  budgetBytes: number
  /** What the history weighs now. */
  usedBytes: number
  /** How full it is against the budget. */
  state: BudgetState
  /** The retention settings a cleanup pass takes its orders from. */
  retention: HistoryRetention
  /** True when nothing can be freed, so no new history is written. */
  blocked: boolean
}

/** The budget state for a size in bytes. */
export function budgetState(usedBytes: number): BudgetState {
  if (usedBytes >= HISTORY_BUDGET_BYTES) return 'full'
  if (usedBytes >= HISTORY_BUDGET_BYTES * BUDGET_CRITICAL_RATIO) return 'critical'
  if (usedBytes >= HISTORY_BUDGET_BYTES * BUDGET_WARNING_RATIO) return 'warning'
  return 'under'
}

/** One thing a cleanup pass could remove. */
export interface CleanupItem {
  /** The group it belongs to. */
  group: CleanupGroup
  /** What it is, for the preview and the notification. */
  label: string
  /** The workflow it belongs to. */
  workflowId: string
  /** When the oldest record it holds was written. Oldest first inside a group. */
  oldestAt: number
  /** What removing it would free. */
  bytes: number
  /** The runs it would remove. A deleted workflow takes all of its own. */
  runIds: string[]
}

export interface CleanupPlan {
  /** What the pass would remove, in the order it would remove it. */
  items: CleanupItem[]
  /** What the pass would free. */
  bytes: number
  /** Nothing can be freed: everything is protected, or there is nothing left. */
  blocked: boolean
}

/**
 * What one cleanup pass would remove.
 *
 * The groups are taken in the order given, and inside a group the oldest goes
 * first. A pass frees up to `passBytes`; it may leave a group half empty, and
 * it moves on to the next group when the one before it cannot free enough.
 * A protected workflow is never removed.
 */
export function planCleanup(
  items: readonly CleanupItem[],
  order: readonly CleanupGroup[],
  protectedWorkflowIds: readonly string[] = [],
  passBytes: number = CLEANUP_PASS_BYTES,
): CleanupPlan {
  const chosen: CleanupItem[] = []
  let bytes = 0
  for (const group of order) {
    const inGroup = items
      .filter((item) => item.group === group && !protectedWorkflowIds.includes(item.workflowId))
      .sort((a, b) => a.oldestAt - b.oldestAt || a.label.localeCompare(b.label))
    for (const item of inGroup) {
      if (bytes >= passBytes) break
      chosen.push(item)
      bytes += item.bytes
    }
    if (bytes >= passBytes) break
  }
  return { items: chosen, bytes, blocked: chosen.length === 0 }
}

/** One line of a preview: how many of a group, and how much they are worth. */
export interface CleanupSummary {
  group: CleanupGroup
  count: number
  bytes: number
}

/** Counts a plan by group, in the order the groups first appear. */
export function summariseCleanup(items: readonly CleanupItem[]): CleanupSummary[] {
  const groups = new Map<CleanupGroup, CleanupSummary>()
  for (const item of items) {
    const entry = groups.get(item.group) ?? { group: item.group, count: 0, bytes: 0 }
    entry.count += 1
    entry.bytes += item.bytes
    groups.set(item.group, entry)
  }
  return [...groups.values()]
}

/** A size in bytes, for a person to read: "512 B", "2.0 KB", "4.2 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The group a deleted workflow belongs to, from when it was deleted. */
export function groupForDeletion(
  deletedAt: number,
  now: number,
  longAgoDays: number,
): CleanupGroup {
  return now - deletedAt >= longAgoDays * DAY_MS ? 'deleted-long-ago' : 'deleted'
}
