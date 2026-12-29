import type { WorkflowChange } from './types'
/**
 * The contract between the worker and the desktop app.
 *
 * `LiveState` is exactly what `GET /state` returns (KAN-53): everything the
 * app draws, in one read. The worker builds it; the app only reads it. Both
 * sides import this type, so if they drift apart the typecheck fails.
 *
 * Timestamps are UTC epoch milliseconds on the worker's clock. `clock` says
 * which clock that is (real time, or the scaled demo clock), so the app draws
 * countdowns on the same one.
 */
import type { ClockConfig } from './clock'
import type { Run, Settings, Step, StepRun, Workflow } from './types'

export interface LiveState {
  latest?: UsageRun[]
  changes?: WorkflowChange[]
  archived?: Pick<Workflow, 'id' | 'name'>[]
  notifications?: InboxItem[]
  /** The clock the worker runs on. Same numbers as `GET /clock`. */
  clock: ClockConfig
  /** When the worker produced this snapshot, on that clock. */
  generatedAt: number
  /**
   * Every workflow not deleted, active or paused, plus any deleted one whose
   * run is still open (so the Live screen can still draw that run).
   */
  workflows: Workflow[]
  /** The current steps of those workflows. Runs read their own copies (`StepRun.title`). */
  steps: Step[]
  /**
   * Every run the worker still has as `running`. The app hides a run the
   * moment its own outcome changes (all steps done, or past its last
   * deadline), without waiting for the next poll.
   */
  runs: Run[]
  /** The step runs of those runs. */
  stepRuns: StepRun[]
  settings: Settings
}

/** Why a write didn't happen. Nothing was changed. */
export interface WriteFailure {
  ok: false
  /**
   * offline  - the request never reached the worker
   * rejected - the worker refused it (run ended, step not workable, invalid draft…)
   * error    - anything else
   */
  reason: 'offline' | 'rejected' | 'error'
  /** Plain words, shown to the user as is. */
  message: string
}

/** The answer to `POST /step-runs/:id/complete`, as the app sees it. */
export type CompleteStepResult =
  | {
      ok: true
      /** The step run as saved: `completedAt` stamped by the worker, `earlyMinutes` set. */
      stepRun: StepRun
    }
  | WriteFailure

/**
 * The answer to saving a workflow (`POST /workflows` for a new one,
 * `PUT /workflows/:id` for an edit; KAN-53). The worker checks the draft with
 * `checkDraft` again and writes the change log with `describeChanges`.
 */
export type SaveWorkflowResult = { ok: true; workflowId: string } | WriteFailure

/** The answer to deleting (archiving) or restoring a workflow. */
export type WriteResult = { ok: true } | WriteFailure

/**
 * Why the app is offline. The main process knows why; the renderer says it
 * in words, because only it knows the language.
 */
export type ConnectionReason =
  /** The Worker could not be reached. The app is retrying. */
  | 'sync-failed'
  /** There is no Worker yet: the app has to be connected to one. */
  | 'needs-setup'
  /** The cloud source could not read the workflows. */
  | 'load-failed'
  /** The desktop app lost its bridge to the main process. */
  | 'desktop-failed'

/** Whether the app is in touch with the worker. */
export type Connection =
  | { status: 'connecting' }
  | { status: 'live'; lastSyncAt: number }
  | { status: 'offline'; lastSyncAt: number | null; reason: ConnectionReason }

/**
 * Which Worker the app is talking to.
 *
 * The app can be pointed at a Worker two ways: an environment pair
 * (`WEFT_API_URL` and `WEFT_API_KEY`), or a connection saved in the OS
 * keychain. The environment wins, and it *pins* the app: a connection made
 * in the app cannot replace it, because that would silently ignore the
 * address the app was launched with.
 */
export interface ConnectionTarget {
  /** The Worker origin in use, or null when there is no connection yet. */
  origin: string | null
  /** True when the environment pinned the connection. */
  pinned: boolean
}

/**
 * Where the app's data comes from. `sample` is development only; a packaged
 * app is always `cloud`.
 */
export type StateSourceKind = 'sample' | 'cloud'

export interface InboxItem {
  runId?: string
  id: string
  channel: 'os' | 'in_app' | 'email'
  type: string
  workflow: string
  step: string | null
  createdAt: number
  failed: boolean
  pending: boolean
}
export type MailSettings = Pick<Settings, 'recipientEmail' | 'rewardThresholdRatio'>
export interface Snapshot extends LiveState {
  notifications: InboxItem[]
}

export type UsageRun = Pick<
  Run,
  'workflowId' | 'startedAt' | 'endedAt' | 'status' | 'scheduledStartAt'
> & { duration: number }
export interface UsagePage {
  stats: { total: number; passed: number; failed: number; average: number | null }
  runs: (UsageRun & { sequence: number })[]
  more: boolean
}
