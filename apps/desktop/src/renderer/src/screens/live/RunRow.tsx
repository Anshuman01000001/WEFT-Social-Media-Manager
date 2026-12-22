import { ChevronDown } from 'lucide-react'
import { useState, type JSX } from 'react'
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
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import { Countdown } from './Countdown'
import { formatBanked, formatCountdown, type LiveRow, type OverdueChip } from './model'

/**
 * One open run: the workflow's colour stripe, its name, the current step,
 * the ring, Done, and underneath any overdue chips and banked minutes.
 */
export function RunRow({
  row,
  onComplete,
}: {
  row: LiveRow
  onComplete: (stepRunId: string, title: string) => void
}): JSX.Element {
  const { current } = row
  return (
    <li
      aria-label={row.workflowName}
      data-color={row.color}
      className="bg-card relative flex flex-col gap-2 overflow-hidden rounded-lg border py-3 pr-4 pl-5"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ backgroundColor: row.color }}
      />
      <div className="flex items-center gap-4">
        <span className="w-44 shrink-0 truncate font-medium">{row.workflowName}</span>
        <span className="min-w-0 flex-1 truncate text-sm">
          {current ? (
            <>
              <span>{current.title}</span>{' '}
              <span className="text-muted-foreground">
                ({current.position}/{row.stepCount})
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">Only overdue steps left</span>
          )}
        </span>
        {current ? (
          <Countdown
            ms={current.remainingMs}
            fractionLeft={current.fractionLeft}
            cue={current.cue}
            label={`${formatCountdown(current.remainingMs)} left on ${current.title}`}
          />
        ) : (
          <Countdown
            ms={row.runEndsInMs}
            fractionLeft={0}
            cue="overdue"
            label={`Run ends in ${formatCountdown(row.runEndsInMs)}`}
          />
        )}
        <div className="w-20 shrink-0 text-right">
          {current && current.canComplete && (
            <DoneButton
              title={current.title}
              detail={`${row.workflowName} · step ${current.position} of ${row.stepCount}.`}
              onConfirm={() => onComplete(current.stepRunId, current.title)}
            />
          )}
        </div>
      </div>
      {(row.overdue.length > 0 || row.bankedMinutes > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {row.overdue.map((chip) => (
            <OverdueChipButton
              key={chip.stepRunId}
              chip={chip}
              onComplete={() => onComplete(chip.stepRunId, chip.title)}
            />
          ))}
          {row.bankedMinutes > 0 && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {formatBanked(row.bankedMinutes)}
            </span>
          )}
        </div>
      )}
    </li>
  )
}

/** Done, behind a confirm dialog: the cloud stamps the time, and there is no undo. */
function DoneButton({
  title,
  detail,
  onConfirm,
}: {
  title: string
  detail: string
  onConfirm: () => void
}): JSX.Element {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm">Done</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Mark “{title}” as done?</AlertDialogTitle>
          <AlertDialogDescription>
            {detail} The time is recorded when you confirm. It can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Mark done</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** A red chip for an overdue step. Its popover completes the step late (no reward). */
function OverdueChipButton({
  chip,
  onComplete,
}: {
  chip: OverdueChip
  onComplete: () => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700 outline-none focus-visible:ring-[3px] dark:bg-red-950 dark:text-red-300"
        >
          Step {chip.position} overdue
          <ChevronDown className="size-3" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="flex flex-col gap-3">
        <p className="text-sm">
          {chip.title} · overdue {formatCountdown(chip.overdueMs)}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setOpen(false)
            onComplete()
          }}
        >
          Mark done (late)
        </Button>
      </PopoverContent>
    </Popover>
  )
}
