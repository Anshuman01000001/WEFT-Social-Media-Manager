import {
  classifyCompletion,
  earlyMinutes,
  type CompleteStepResult,
  type Connection,
  type LiveState,
} from '@weft/shared'
import { useEffect, useState, type JSX } from 'react'
import { completeStep, useLiveStore } from '../../state/liveStore'
import { RunRow } from './RunRow'
import {
  buildRows,
  formatBanked,
  formatCountdown,
  nextStart,
  type LiveRow,
  type StepLine,
} from './model'
import { useNow } from './useNow'

/** The Live workflows screen, wired to the live store and the clock. */
export function LiveWorkflows(): JSX.Element {
  const state = useLiveStore((s) => s.state)
  const connection = useLiveStore((s) => s.connection)
  const now = useNow(state?.clock)
  return (
    <LiveWorkflowsView state={state} connection={connection} now={now} onComplete={completeStep} />
  )
}

interface Notice {
  tone: 'success' | 'error'
  text: string
  /** Set on an early completion: the hook for the reward animation (KAN-59). */
  reward?: boolean
}

/** The screen itself, from plain inputs. */
export function LiveWorkflowsView({
  state,
  connection,
  now,
  onComplete,
}: {
  state: LiveState | null
  connection: Connection
  now: number
  onComplete: (stepRunId: string) => Promise<CompleteStepResult>
}): JSX.Element {
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), notice.tone === 'error' ? 8000 : 5000)
    return () => clearTimeout(id)
  }, [notice])

  async function complete(step: StepLine, row: LiveRow): Promise<void> {
    const { title } = step
    const result = await onComplete(step.stepRunId)
    if (!result.ok) {
      setNotice({ tone: 'error', text: `Couldn't save: ${result.message}. Nothing was changed.` })
      return
    }
    const { completedAt, dueAt, stepId } = result.stepRun
    const estimate = state?.steps.find((s) => s.id === stepId)?.estimateMinutes ?? 0
    const threshold = state?.settings.rewardThresholdRatio
    const at = completedAt ?? now
    const timing = classifyCompletion(at, dueAt, estimate, threshold)
    // The last step ends the run.
    const ending = step.isLast ? ` · ${row.workflowName} complete` : ''
    if (timing === 'early') {
      const banked = formatBanked(earlyMinutes(at, dueAt, estimate, threshold))
      setNotice({ tone: 'success', text: `${title} done early · ${banked}${ending}`, reward: true })
    } else if (timing === 'on_time') {
      setNotice({ tone: 'success', text: `${title} done on time${ending}` })
    } else {
      setNotice({ tone: 'success', text: `${title} done late · no reward${ending}` })
    }
  }

  const rows = state ? buildRows(state, now) : []
  const upcoming = state && rows.length === 0 ? nextStart(state, now) : null

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="sr-only">Live workflows</h1>

      {connection.status === 'offline' && (
        <p
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          Offline. Changes can't be saved until the connection is back.
          {connection.lastSyncAt !== null &&
            ` Showing what the app last knew at ${new Date(connection.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}{' '}
          {connection.message}
        </p>
      )}

      {!state && connection.status !== 'offline' && (
        <p className="text-muted-foreground">Connecting…</p>
      )}

      {state && rows.length === 0 && (
        <div className="text-muted-foreground py-12 text-center">
          <p>Nothing is running right now.</p>
          {upcoming && (
            <p className="mt-1 text-sm">
              Next: {upcoming.workflowName} starts in {formatCountdown(upcoming.inMs)}
            </p>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <ul aria-label="Open runs" className="flex flex-col gap-2">
          {rows.map((row) => (
            <RunRow
              key={row.runId}
              row={row}
              now={now}
              onComplete={(step, r) => void complete(step, r)}
            />
          ))}
        </ul>
      )}

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          data-reward={notice.reward ? 'early' : undefined}
          className={
            notice.tone === 'error'
              ? 'fixed right-4 bottom-4 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 shadow-md dark:border-red-900 dark:bg-red-950 dark:text-red-200'
              : 'bg-popover text-popover-foreground fixed right-4 bottom-4 rounded-md border px-4 py-2 text-sm shadow-md'
          }
        >
          {notice.text}
        </p>
      )}
    </section>
  )
}
