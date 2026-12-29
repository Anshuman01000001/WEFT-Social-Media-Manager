import { connectionText } from '../../app/connectionText'
import { rejectionText } from '../../app/rejectionText'
import { useText } from '../../app/timeFormat'
import {
  classifyCompletion,
  earlyMinutes,
  type CompleteStepResult,
  type CompletionTiming,
  type Connection,
  type LiveState,
} from '@weft/shared'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type JSX } from 'react'
import { useClockTime } from '../../app/timeFormat'
import { completeStep, useLiveStore } from '../../state/liveStore'
import { focusVisible, jumpTarget } from './focus'
import { CELEBRATE_MS, ENDING_HOLD_MS } from './juice'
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
export function LiveWorkflows({ initialRunId }: { initialRunId?: string }): JSX.Element {
  const state = useLiveStore((s) => s.state)
  const connection = useLiveStore((s) => s.connection)
  const now = useNow(state?.clock)
  return (
    <LiveWorkflowsView
      initialRunId={initialRunId}
      state={state}
      connection={connection}
      now={now}
      onComplete={completeStep}
    />
  )
}

interface Notice {
  /** A new notice animates in even when its text repeats. */
  id: number
  tone: 'success' | 'error'
  text: string
  /** Set on an early completion: the hook for the reward animation (KAN-59). */
  reward?: boolean
}

/** A run just finished here, as it last looked, and where it sat in the list. */
interface Ending {
  row: LiveRow
  index: number
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

/**
 * The rows to draw: the live ones, plus any run just finished here, kept in
 * its old place (and drawn as it last looked) until its hold is over.
 */
function withEnding(
  rows: LiveRow[],
  ending: Record<string, Ending>,
): { row: LiveRow; isEnding: boolean }[] {
  const shown = rows.map((row) => {
    const end = ending[row.runId]
    return { row: end ? end.row : row, isEnding: end !== undefined }
  })
  const live = new Set(rows.map((r) => r.runId))
  const gone = Object.values(ending)
    .filter((e) => !live.has(e.row.runId))
    .sort((a, b) => a.index - b.index)
  for (const e of gone) {
    shown.splice(Math.min(e.index, shown.length), 0, { row: e.row, isEnding: true })
  }
  return shown
}

/** The screen itself, from plain inputs. */
export function LiveWorkflowsView({
  initialRunId,
  state,
  connection,
  now,
  onComplete,
}: {
  initialRunId?: string
  state: LiveState | null
  connection: Connection
  now: number
  onComplete: (stepRunId: string) => Promise<CompleteStepResult>
}): JSX.Element {
  const t = useText()

  const [notice, setNoticeState] = useState<Notice | null>(null)
  // Steps just done here, celebrating for a moment (see juice.tsx).
  const [celebrations, setCelebrations] = useState<Record<string, CompletionTiming>>({})
  // Runs just finished here: held on screen, reading "Complete", then collapsed.
  const [ending, setEnding] = useState<Record<string, Ending>>({})
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNoticeState(null), notice.tone === 'error' ? 8000 : 5000)
    return () => clearTimeout(id)
  }, [notice])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach(clearTimeout)
  }, [])

  function later(fn: () => void, ms: number): void {
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }

  function setNotice(next: Omit<Notice, 'id'>): void {
    setNoticeState({ ...next, id: Date.now() })
  }

  const formatTime = useClockTime()
  const rows = state ? buildRows(state, now) : []

  // The focused workflow: its run alone, the rest hidden (KAN-58).
  const [focusedRunId, setFocusedRunId] = useState<string | null>(initialRunId ?? null)
  useEffect(() => {
    void window.weft?.count?.(rows.length).catch(() => undefined)
  }, [rows.length])

  // Number keys jump between running workflows; Escape shows them all again.
  // The rows are read through a ref, so the listener is registered once
  // rather than on every clock tick.
  const rowsRef = useRef(rows)
  useEffect(() => {
    rowsRef.current = rows
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            'input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog], [role=menu]',
          ))
      )
        return
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key === 'Escape') {
        setFocusedRunId(null)
        return
      }
      const target = jumpTarget(rowsRef.current, event.key)
      if (target) setFocusedRunId(target)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function complete(step: StepLine, row: LiveRow): Promise<void> {
    const { title } = step
    const result = await onComplete(step.stepRunId)
    if (!result.ok) {
      const reason = rejectionText(result.code, result.message, t)
      setNotice({
        tone: 'error',
        text: t(
          `Couldn't save: ${reason}. Nothing was changed.`,
          `Não foi possível salvar: ${reason}. Nada foi alterado.`,
        ),
      })
      return
    }
    const { completedAt, dueAt, estimateMinutes: estimate } = result.stepRun
    const threshold = state?.settings.rewardThresholdRatio
    const at = completedAt ?? now
    const timing = classifyCompletion(at, dueAt, estimate, threshold)
    const bankedMinutes = timing === 'early' ? earlyMinutes(at, dueAt, estimate, threshold) : 0

    const { stepRunId } = step
    setCelebrations((c) => ({ ...c, [stepRunId]: timing }))
    later(() => setCelebrations((c) => without(c, stepRunId)), CELEBRATE_MS)
    if (step.isLast) {
      // The last step ends the run: hold it, with this step's minutes counted in.
      const { runId } = row
      const index = Math.max(
        rows.findIndex((r) => r.runId === runId),
        0,
      )
      const final = { ...row, bankedMinutes: row.bankedMinutes + bankedMinutes }
      setEnding((e) => ({ ...e, [runId]: { row: final, index } }))
      later(() => setEnding((e) => without(e, runId)), ENDING_HOLD_MS)
    }

    const ended = step.isLast ? ` · ${row.workflowName} ${t('complete', 'concluído')}` : ''
    if (timing === 'early') {
      const banked = formatBanked(bankedMinutes)
      setNotice({
        tone: 'success',
        text: `${title} ${t('done early', 'concluída antes do prazo')} · ${banked.replace('banked', t('banked', 'acumulados'))}${ended}`,
        reward: true,
      })
    } else if (timing === 'on_time') {
      setNotice({
        tone: 'success',
        text: `${title} ${t('done on time', 'concluída no prazo')}${ended}`,
      })
    } else {
      setNotice({
        tone: 'success',
        text: `${title} ${t('done late · no reward', 'concluída com atraso · sem recompensa')}${ended}`,
      })
    }
  }

  const shown = withEnding(rows, ending)
  // A focus shows its run alone, the rest hidden (KAN-58).
  const visible = focusVisible(shown, focusedRunId)
  const focused = visible.find(({ row }) => row.runId === focusedRunId)
  const upcoming = state && visible.length === 0 ? nextStart(state, now) : null

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="sr-only">{t('Live workflows', 'Fluxos ativos')}</h1>

      {connection.status === 'offline' && (
        <p
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          {t(
            "Offline. Changes can't be saved until the connection is back.",
            'Sem conexão. As alterações só podem ser salvas quando a conexão voltar.',
          )}
          {connection.lastSyncAt !== null &&
            t(
              ` Showing what the app last knew at ${formatTime(connection.lastSyncAt)}.`,
              ` Última atualização às ${formatTime(connection.lastSyncAt)}.`,
            )}{' '}
          {connectionText(connection.reason, t)}
        </p>
      )}

      {!state && connection.status !== 'offline' && (
        <p className="text-muted-foreground">{t('Connecting…', 'Conectando…')}</p>
      )}

      {focused && (
        <div
          role="region"
          aria-label="Focused workflow"
          className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2 text-sm"
        >
          <p>
            {t('Showing', 'Exibindo')}{' '}
            <span className="font-medium" style={{ color: focused.row.color }}>
              {focused.row.workflowName}
            </span>{' '}
            {t('only.', 'apenas.')}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs">
              {t('Press Esc for all', 'Esc para ver todos')}
            </span>
            <button
              type="button"
              onClick={() => setFocusedRunId(null)}
              className="hover:bg-accent rounded-md border px-2 py-1 text-xs"
            >
              {t('Show all workflows', 'Mostrar todos os fluxos')}
            </button>
          </div>
        </div>
      )}

      {state && visible.length === 0 && (
        <div className="text-muted-foreground py-12 text-center">
          <p>{t('Nothing is running right now.', 'Nenhum fluxo ativo no momento.')}</p>
          {upcoming && (
            <p className="mt-1 text-sm">
              {t('Next:', 'Próximo:')} {upcoming.workflowName} {t('starts in', 'começa em')}{' '}
              {formatCountdown(upcoming.inMs)}
            </p>
          )}
        </div>
      )}

      {/* Stays mounted while the last run collapses out, so its exit can play. */}
      {state && (
        <ul aria-label={t('Open runs', 'Execuções abertas')} className="flex flex-col">
          <AnimatePresence key={focused?.row.runId ?? 'all'} initial={false}>
            {visible.map(({ row, isEnding }) => (
              <RunRow
                key={row.runId}
                row={row}
                now={now}
                celebrations={celebrations}
                ending={isEnding}
                onComplete={(step, r) => void complete(step, r)}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <AnimatePresence>
        {notice && (
          <motion.p
            key={notice.id}
            role={notice.tone === 'error' ? 'alert' : 'status'}
            data-reward={notice.reward ? 'early' : undefined}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className={
              notice.tone === 'error'
                ? 'fixed right-4 bottom-4 rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 shadow-md dark:border-red-900 dark:bg-red-950 dark:text-red-200'
                : 'bg-popover text-popover-foreground fixed right-4 bottom-4 rounded-md border px-4 py-2 text-sm shadow-md'
            }
          >
            {notice.text}
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  )
}
