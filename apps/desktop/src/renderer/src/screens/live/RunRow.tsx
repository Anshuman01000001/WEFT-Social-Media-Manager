import { useText } from '../../app/timeFormat'
import { useClockTime } from '../../app/timeFormat'
import type { CompletionTiming } from '@weft/shared'
import { AlertCircle, Check, ChevronDown, CircleDot, Lock } from 'lucide-react'
import { motion } from 'motion/react'
import { useId, useState, type JSX } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../../components/ui/alert-dialog'
import { Button } from '../../components/ui/button'
import { cn } from '../../lib/utils'
import { Countdown } from './Countdown'
import { BankedCounter, Burst, PopIn, Sweep } from './juice'
import { formatBanked, formatCountdown, formatMinutes, type LiveRow, type StepLine } from './model'

const TIMING_LABEL = { early: 'early', on_time: 'on time', late: 'late' } as const

/**
 * One open run. Collapsed: colour stripe, name, current step, the ring and
 * the overdue count. Click to open the list of every step; click a step for
 * its details, which is where a step is marked done.
 *
 * `celebrations` marks the steps just done here, by step run id, for their
 * animation. `ending` is set while a run just finished holds on screen,
 * reading "Complete", before it collapses out of the list.
 */
export function RunRow({
  row,
  now,
  onComplete,
  celebrations = {},
  ending = false,
}: {
  row: LiveRow
  now: number
  onComplete: (step: StepLine, row: LiveRow) => void
  celebrations?: Record<string, CompletionTiming>
  ending?: boolean
}): JSX.Element {
  const t = useText()

  const [open, setOpen] = useState(false)
  const listId = useId()
  const { current } = row

  return (
    <motion.li
      aria-label={row.workflowName}
      data-color={row.color}
      data-ending={ending || undefined}
      className="bg-card relative mb-2 overflow-hidden rounded-lg border"
      exit={{ height: 0, opacity: 0, marginBottom: 0 }}
      transition={{ duration: 0.35, ease: 'easeInOut' }}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ backgroundColor: row.color }}
      />
      {ending && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: row.color }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.12 }}
          transition={{ duration: 0.3 }}
        />
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="hover:bg-accent/50 focus-visible:ring-ring/50 flex w-full items-center gap-4 py-3 pr-4 pl-5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
      >
        <span className="w-44 shrink-0 truncate font-medium">{row.workflowName}</span>
        {ending ? (
          <motion.span
            className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
          >
            <Check aria-hidden className="size-4" /> {t('Complete', 'Concluído')}
          </motion.span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm">
            <span>{current.title}</span>{' '}
            <span className="text-muted-foreground">
              ({current.position}/{row.stepCount})
            </span>
          </span>
        )}
        <BankedCounter minutes={row.bankedMinutes} />
        {!ending && row.overdueCount > 0 && (
          <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
            {row.overdueCount} {t('overdue', 'em atraso')}
          </span>
        )}
        {!ending && (
          <Countdown
            ms={current.remainingMs}
            fractionLeft={current.fractionLeft}
            cue={current.cue}
            label={`${formatCountdown(current.remainingMs)} left on ${current.title}`}
          />
        )}
        <ChevronDown
          aria-hidden
          className={cn(
            'text-muted-foreground size-4 shrink-0 transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <ol
          id={listId}
          aria-label={`Steps of ${row.workflowName}`}
          className="flex flex-col gap-1 border-t py-2 pr-4 pl-5"
        >
          {row.steps.map((step) => (
            <StepItem
              key={step.stepRunId}
              step={step}
              row={row}
              now={now}
              celebrate={celebrations[step.stepRunId]}
              onComplete={() => onComplete(step, row)}
            />
          ))}
        </ol>
      )}
    </motion.li>
  )
}

const STATE_STYLE: Record<StepLine['state'], string> = {
  done: 'text-muted-foreground',
  current: 'bg-accent font-medium',
  overdue: 'text-red-700 dark:text-red-400',
  locked: 'text-muted-foreground opacity-70',
}

function StateIcon({
  state,
  className,
}: {
  state: StepLine['state']
  className?: string
}): JSX.Element {
  const props = { 'aria-hidden': true, className: cn('size-4 shrink-0', className) }
  if (state === 'done') return <Check {...props} />
  if (state === 'current') return <CircleDot {...props} />
  if (state === 'overdue') return <AlertCircle {...props} />
  return <Lock {...props} />
}

/** The one-line status of a step in the list. */
function statusText(
  t: ReturnType<typeof useText>,
  step: StepLine,
  formatClockTime: (ms: number) => string,
): string {
  switch (step.state) {
    case 'done':
      return `${t('Done', 'Concluída')} ${formatClockTime(step.completedAt ?? 0)} · ${t(TIMING_LABEL[step.timing ?? 'on_time'], { early: 'antecipada', on_time: 'no prazo', late: 'atrasada' }[step.timing ?? 'on_time'])}`
    case 'current':
      return `${t('Current · due', 'Atual · prazo')} ${formatClockTime(step.dueAt)}`
    case 'overdue':
      return `${t('Overdue', 'Em atraso')} ${formatCountdown(-step.remainingMs)}`
    case 'locked':
      return `${t('Locked · opens', 'Bloqueada · abre às')} ${formatClockTime(step.opensAt ?? step.dueAt)} ${t('or when', 'ou quando')} ${step.previousTitle} ${t('is done', 'terminar')}`
  }
}

/** One step in a run's list. Click it for its details. */
function StepItem({
  step,
  row,
  now,
  celebrate,
  onComplete,
}: {
  step: StepLine
  row: LiveRow
  now: number
  /** Set while this step is celebrating having just been done here. */
  celebrate?: CompletionTiming
  onComplete: () => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const t = useText()
  const detailsId = useId()
  const formatClockTime = useClockTime()
  // A step just done shows as done at once, even before the new snapshot lands.
  const state = celebrate ? 'done' : step.state

  return (
    <li aria-current={step.state === 'current' ? 'step' : undefined} data-celebrate={celebrate}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'hover:bg-accent/70 focus-visible:ring-ring/50 relative flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-300 outline-none focus-visible:ring-[3px]',
          STATE_STYLE[state],
        )}
      >
        {celebrate && <Sweep timing={celebrate} />}
        <span className="relative shrink-0">
          <PopIn popping={celebrate !== undefined}>
            <StateIcon
              state={state}
              className={
                celebrate && celebrate !== 'late'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : undefined
              }
            />
          </PopIn>
          {celebrate === 'early' && <Burst color={row.color} />}
        </span>
        <span className="w-40 shrink-0 truncate">
          {step.position} {step.title}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs">
          {statusText(t, step, formatClockTime)}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div
          id={detailsId}
          role="region"
          aria-label={`${step.title} details`}
          className="text-muted-foreground mt-1 mb-2 ml-9 flex flex-col gap-1 rounded-md border px-3 py-2 text-sm"
        >
          <StepDetails step={step} row={row} now={now} onComplete={onComplete} />
        </div>
      )}
    </li>
  )
}

function StepDetails({
  step,
  row,
  now,
  onComplete,
}: {
  step: StepLine
  row: LiveRow
  now: number
  onComplete: () => void
}): JSX.Element {
  const t = useText()

  const estimate = `${formatMinutes(step.estimateMinutes)} ${t('estimate', 'estimativa')}`
  const formatClockTime = useClockTime()
  const due = formatClockTime(step.dueAt)

  switch (step.state) {
    case 'done':
      return (
        <>
          <p className="text-foreground">
            {t('Done at', 'Concluída às')} {formatClockTime(step.completedAt ?? 0)} ·{' '}
            {t(
              TIMING_LABEL[step.timing ?? 'on_time'],
              { early: 'antecipada', on_time: 'no prazo', late: 'atrasada' }[
                step.timing ?? 'on_time'
              ],
            )}
            {step.bankedMinutes > 0 && ` · ${formatBanked(step.bankedMinutes)}`}
          </p>
          <p>
            {t('Was due', 'Prazo')} {due} · {estimate}
          </p>
        </>
      )
    case 'current':
      return (
        <>
          <p className="text-foreground">
            {t('Due', 'Prazo')} {due} · {formatCountdown(step.remainingMs)}{' '}
            {t('left ·', 'restantes ·')} {estimate}
          </p>
          <p>
            {now <= step.earlyUntil
              ? t(
                  `Done by ${formatClockTime(step.earlyUntil)} counts as early.`,
                  `Conclua até ${formatClockTime(step.earlyUntil)} para receber a recompensa.`,
                )
              : t(
                  'Past the early window: done now counts as on time.',
                  'Ainda dentro do prazo, sem recompensa.',
                )}
          </p>
          {step.canComplete && <CompleteButton step={step} row={row} onConfirm={onComplete} />}
        </>
      )
    case 'overdue':
      return (
        <>
          <p className="text-red-700 dark:text-red-400">
            {t('Was due', 'Prazo')} {due} {t('· overdue', '· atraso')}{' '}
            {formatCountdown(-step.remainingMs)} · {estimate}
          </p>
          <p>
            {t(
              'Can still be done, without reward, until the run ends at',
              'Pode concluir sem recompensa até o fim às',
            )}{' '}
            {formatClockTime(row.endsAt)}.
          </p>
          {step.canComplete && <CompleteButton step={step} row={row} late onConfirm={onComplete} />}
        </>
      )
    case 'locked':
      return (
        <>
          <p className="text-foreground">
            {t('Opens at', 'Começa às')} {formatClockTime(step.opensAt ?? step.dueAt)}
            {t(', or as soon as', ', ou assim que')} {step.previousTitle}{' '}
            {t('is done.', 'for concluída.')}
          </p>
          <p>
            {t('Due', 'Prazo')} {due} · {estimate}
          </p>
        </>
      )
  }
}

/** "A", "A and B", "A, B and C". */
function listOf(titles: string[]): string {
  if (titles.length <= 1) return titles.join('')
  return `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`
}

/** Mark done, behind a confirm dialog: the cloud stamps the time, and there is no undo. */
function CompleteButton({
  step,
  row,
  late = false,
  onConfirm,
}: {
  step: StepLine
  row: LiveRow
  late?: boolean
  onConfirm: () => void
}): JSX.Element {
  const t = useText()

  const label = late ? t('Mark done (late)', 'Concluir com atraso') : t('Mark done', 'Concluir')
  const missed = step.wouldMiss
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant={late ? 'outline' : 'default'} className="mt-1 self-start">
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('Mark “', 'Marcar “')}
            {step.title}
            {t('” as done', '” como concluída')}
            {late ? t(' (late)', ' (com atraso)') : ''}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {row.workflowName} {t('· step', '· etapa')} {step.position} {t('of', 'de')}{' '}
            {row.stepCount}
            {t(
              ". The time is recorded when you confirm. It can't be undone.",
              '. O horário é registrado na confirmação. Não é possível desfazer.',
            )}
            {step.isLast &&
              t(
                ' This is the last step: marking it done ends the run.',
                ' Concluir a última etapa encerra a execução.',
              )}
            {step.isLast &&
              missed.length > 0 &&
              t(
                ` ${listOf(missed)} ${missed.length === 1 ? 'was' : 'were'} never done and will be recorded as missed.`,
                ` Etapas perdidas: ${missed.join(', ')}.`,
              )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('Cancel', 'Cancelar')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
