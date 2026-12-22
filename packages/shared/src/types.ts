/**
 * The domain types shared by the worker and the desktop app.
 *
 * These mirror the tables in D1. They are types only - no runtime code and no
 * validation. The worker owns the data; both sides speak these shapes.
 *
 * All timestamps are epoch milliseconds in UTC.
 */

/**
 * How far along a run is.
 *
 * - `running`   - at least one step is still open
 * - `completed` - the last step was done (a pass; earlier steps never done count as missed)
 * - `timed_out` - the run ended on its own at its last deadline (a fail)
 */
export type RunStatus = 'running' | 'completed' | 'timed_out'

/** Where a single step of a run has got to. */
export type StepRunStatus = 'pending' | 'active' | 'overdue' | 'completed'

/** Which surface a notification is delivered on. */
export type NotificationChannel = 'email' | 'os' | 'in_app'

/** Whether a notification has gone out yet. */
export type NotificationStatus = 'pending' | 'sent' | 'delivered' | 'failed'

export interface Workflow {
  id: string
  name: string
  color: string
  icon: string
  /** The repeat interval, always in minutes. */
  loopIntervalMinutes: number
  /** When this workflow is next due to start. */
  nextStartAt: number
  /** False while paused: keeps its setup, starts no new runs. */
  isActive: boolean
  /** The one tag, which is also its category for Reports. Null when untagged. */
  tag: string | null
  /**
   * Set when the workflow is deleted. Deleting archives: the row stays, so its
   * history survives, but it never starts again and the setup screen hides it.
   * A run already open when it was deleted still finishes.
   */
  deletedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface Step {
  id: string
  workflowId: string
  position: number
  title: string
  estimateMinutes: number
}

export interface Run {
  id: string
  workflowId: string
  /** The slot this run was scheduled for. Unique with workflowId. */
  scheduledStartAt: number
  startedAt: number
  endedAt: number | null
  status: RunStatus
  /**
   * The "network recovery" mark: null on a run that opened on time. Set by
   * the tick from `recoveryFor()` when it opened the run late.
   */
  recoveredLateMs: number | null
  /** Older slots skipped before this run opened. Null unless recovered. */
  skippedSlots: number | null
  /** The 1-based step position the system picked up at. Null unless recovered, or when every deadline had passed. */
  pickupPosition: number | null
}

export interface StepRun {
  id: string
  runId: string
  /** The step this was made from. Null once that step has been removed from the workflow. */
  stepId: string | null
  /**
   * The step's title and estimate, copied when the run opens. A run reads
   * these, never the step itself, so editing a workflow only changes its
   * next run.
   */
  title: string
  estimateMinutes: number
  position: number
  /** When this step is due. Written once at run start and never moved. */
  dueAt: number
  activatedAt: number | null
  completedAt: number | null
  status: StepRunStatus
  /** Minutes banked by finishing this step early. Zero when not early. */
  earlyMinutes: number
}

/**
 * One entry in a workflow's change log (table `workflow_changes`). Written on
 * every save, delete and restore; never rewritten. The History tab's
 * "Workflow schema" subtab (KAN-67) reads it.
 */
export type WorkflowChangeKind =
  | 'workflow_created'
  | 'workflow_edited'
  | 'workflow_paused'
  | 'workflow_resumed'
  | 'workflow_deleted'
  | 'workflow_restored'
  | 'step_added'
  | 'step_removed'
  | 'step_renamed'
  | 'step_retimed'
  | 'step_moved'

export interface WorkflowChange {
  id: string
  workflowId: string
  at: number
  kind: WorkflowChangeKind
  /** The step concerned, for the step_* kinds. */
  stepId: string | null
  /** What changed, e.g. `{ field: 'name', from: 'Reel', to: 'Post a reel' }` or `{ title: 'Film', position: 1 }`. */
  detail: Record<string, string | number | boolean | null>
}

export interface Settings {
  /** Where the notification emails go. */
  recipientEmail: string
  /** A step counts as early when it beats its deadline by this fraction. */
  rewardThresholdRatio: number
  launchAtLogin: boolean
}
