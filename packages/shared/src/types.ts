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
  isActive: boolean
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
  stepId: string
  position: number
  /** When this step is due. Written once at run start and never moved. */
  dueAt: number
  activatedAt: number | null
  completedAt: number | null
  status: StepRunStatus
  /** Minutes banked by finishing this step early. Zero when not early. */
  earlyMinutes: number
}

export interface Settings {
  /** Where the notification emails go. */
  recipientEmail: string
  /** A step counts as early when it beats its deadline by this fraction. */
  rewardThresholdRatio: number
  launchAtLogin: boolean
}
