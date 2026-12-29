import { useText } from '../../app/timeFormat'
import { rejectionText } from '../../app/rejectionText'
/**
 * The workflow editor (KAN-31 add, KAN-35 edit, KAN-63 tag). The same box
 * for both: "Add new workflow" opens it at the top of the screen, a row's pen
 * opens it in place of the row.
 *
 * Order, as in KAN-31: name, tag, colour, icon; then the steps and "Done with
 * steps"; then the time to finish, the first run and the repeat interval.
 * Saving is checked with the same `checkDraft` the worker uses.
 */
import {
  checkDraft,
  describeMinutes,
  totalEstimateMinutes,
  type SaveWorkflowResult,
  type WorkflowDraft,
} from '@weft/shared'
import { ChevronDown, Tag, Trash } from 'lucide-react'
import { useId, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog'
import { Button } from '../../components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { cn } from '../../lib/utils'
import { ICONS, SWATCHES } from './catalog'
import {
  fromDateTimeInputs,
  parseWhole,
  stepMinutes,
  toDateInput,
  toDaysHours,
  toHoursMinutes,
  toTimeInput,
  type EditorStep,
  type RemovedStep,
} from './model'
import { StepsEditor } from './StepsEditor'

/** At most this many steps are open for editing at once (KAN-31). */
export const MAX_OPEN_STEPS = 3

const fieldClass =
  'border-input bg-background focus-visible:ring-ring/50 h-9 rounded-md border px-3 text-sm outline-none focus-visible:ring-[3px] aria-[invalid=true]:border-red-500'

function Problem({ messages }: { messages: string[] }): JSX.Element | null {
  if (messages.length === 0) return null
  return (
    <div className="text-xs text-red-700 dark:text-red-400">
      {messages.map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  )
}

export function WorkflowEditor({
  initial,
  tags,
  now,
  hasOpenRun = false,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: WorkflowDraft
  /** Every tag in use, to pick from. */
  tags: string[]
  now: number
  /** A run of this workflow is open: say that changes apply from the next run. */
  hasOpenRun?: boolean
  onSave: (draft: WorkflowDraft) => Promise<SaveWorkflowResult>
  onCancel: () => void
  /** Edit only: delete (archive) the workflow, after the confirm here. */
  onDelete?: () => void
}): JSX.Element {
  const t = useText()

  const isNew = initial.id === null
  const nextKey = useRef(0)
  const makeKey = (): string => `k${++nextKey.current}`
  const ids = { name: useId(), start: useId(), every: useId() }

  const [name, setName] = useState(initial.name)
  const [tag, setTag] = useState<string | null>(initial.tag)
  const [color, setColor] = useState(initial.color)
  const [icon, setIcon] = useState(initial.icon)
  const [isActive, setIsActive] = useState(initial.isActive)
  const [steps, setSteps] = useState<EditorStep[]>(() =>
    initial.steps.map((s) => {
      const { hours, minutes } = toHoursMinutes(s.estimateMinutes)
      return {
        key: makeKey(),
        id: s.id,
        title: s.title,
        hours: String(hours),
        minutes: String(minutes),
      }
    }),
  )
  const [openKeys, setOpenKeys] = useState<string[]>([])
  const [removed, setRemoved] = useState<RemovedStep[]>([])
  const [stepsDone, setStepsDone] = useState(!isNew)
  const [startDate, setStartDate] = useState(toDateInput(initial.nextStartAt))
  const [startTime, setStartTime] = useState(toTimeInput(initial.nextStartAt))
  const initialEvery = toDaysHours(initial.loopIntervalMinutes)
  const [everyDays, setEveryDays] = useState(
    initial.loopIntervalMinutes ? String(initialEvery.days) : '',
  )
  const [everyHours, setEveryHours] = useState(
    initial.loopIntervalMinutes ? String(initialEvery.hours) : '',
  )
  const [showProblems, setShowProblems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmBurst, setConfirmBurst] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  // Untouched fields keep their saved value exactly (the inputs round to the
  // minute and to whole hours), so opening and saving changes nothing.
  const startUntouched =
    startDate === toDateInput(initial.nextStartAt) && startTime === toTimeInput(initial.nextStartAt)
  const everyUntouched =
    initial.loopIntervalMinutes > 0 &&
    everyDays === String(initialEvery.days) &&
    everyHours === String(initialEvery.hours)
  const draft: WorkflowDraft = {
    id: initial.id,
    name,
    color,
    icon,
    tag,
    isActive,
    nextStartAt: startUntouched ? initial.nextStartAt : fromDateTimeInputs(startDate, startTime),
    loopIntervalMinutes: everyUntouched
      ? initial.loopIntervalMinutes
      : parseWhole(everyDays) * 24 * 60 + parseWhole(everyHours) * 60,
    steps: steps.map((s) => ({ id: s.id, title: s.title, estimateMinutes: stepMinutes(s) })),
  }
  const check = checkDraft(draft, {
    now,
    savedNextStartAt: isNew ? undefined : initial.nextStartAt,
  })
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
  const visible = showProblems
    ? check.problems.map((p) => {
        const translated = {
          name: 'Informe um nome de até 60 caracteres.',
          tag: 'Informe uma etiqueta de até 30 caracteres.',
          steps: 'Adicione pelo menos uma etapa.',
          interval: `O intervalo deve ser maior que ${check.totalMinutes} minutos.`,
          start: 'Selecione uma data e hora válidas para o início.',
          step:
            p.field === 'step'
              ? `Etapa ${p.index + 1}: informe um nome de até 60 caracteres e pelo menos um minuto.`
              : '',
        }
        return { ...p, message: t(p.message, translated[p.field]) }
      })
    : []
  const messagesFor = (field: string): string[] =>
    visible.filter((p) => p.field === field).map((p) => p.message)
  const stepProblems = new Map<number, string[]>()
  for (const p of visible) {
    if (p.field === 'step')
      stepProblems.set(p.index, [...(stepProblems.get(p.index) ?? []), p.message])
  }

  function openStep(key: string): void {
    setOpenKeys((keys) => [...keys.filter((k) => k !== key), key].slice(-MAX_OPEN_STEPS))
  }

  function addStep(): void {
    const key = makeKey()
    setSteps((s) => [...s, { key, id: null, title: '', hours: '0', minutes: '' }])
    openStep(key)
  }

  function removeStep(key: string): void {
    const index = steps.findIndex((s) => s.key === key)
    const step = steps[index]
    if (!step) return
    setSteps(steps.filter((s) => s.key !== key))
    setOpenKeys((keys) => keys.filter((k) => k !== key))
    setRemoved((r) => [...r, { step, index }])
  }

  function undoRemove(r: RemovedStep): void {
    setRemoved((all) => all.filter((x) => x.step.key !== r.step.key))
    setSteps((s) => {
      const next = [...s]
      next.splice(Math.min(r.index, next.length), 0, r.step)
      return next
    })
  }

  async function submit(): Promise<void> {
    setConfirmBurst(false)
    setSaving(true)
    setSaveError(null)
    const result = await onSave(draft)
    setSaving(false)
    if (!result.ok) {
      const reason = rejectionText(result.code, result.message, t)
      setSaveError(
        t(
          `Couldn't save: ${reason}. Nothing was changed.`,
          `Não foi possível salvar: ${reason}. Nada foi alterado.`,
        ),
      )
    }
  }

  function save(): void {
    setShowProblems(true)
    if (!stepsDone && steps.length > 0) setStepsDone(true)
    if (check.problems.length > 0) {
      // Open the steps that need fixing (up to the limit).
      for (const p of check.problems) {
        const key = p.field === 'step' ? steps[p.index]?.key : undefined
        if (key) openStep(key)
      }
      return
    }
    // Ask about short bursts only when the timing was set or changed here.
    const timingChanged =
      isNew ||
      draft.loopIntervalMinutes !== initial.loopIntervalMinutes ||
      check.totalMinutes !== totalEstimateMinutes(initial.steps.map((s) => s.estimateMinutes))
    if (check.shortBurst && timingChanged) setConfirmBurst(true)
    else void submit()
  }

  function cancel(): void {
    if (dirty) setConfirmDiscard(true)
    else onCancel()
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation()
      cancel()
    }
  }

  const gapMinutes = draft.loopIntervalMinutes - check.totalMinutes
  const title = isNew
    ? t('New workflow', 'Novo fluxo')
    : t(`Edit ${initial.name}`, `Editar ${initial.name}`)

  return (
    <section
      aria-label={title}
      onKeyDown={onKeyDown}
      className="bg-card flex flex-col gap-4 rounded-lg border p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold">{title}</h2>

      {hasOpenRun && (
        <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-200">
          {t(
            'A run is open now. Changes apply from the next run.',
            'Há uma execução em andamento. As alterações valem a partir da próxima.',
          )}
        </p>
      )}

      {/* Name and tag */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor={ids.name} className="text-sm font-medium">
            {t('Name', 'Nome')}
          </label>
          <input
            id={ids.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={messagesFor('name').length > 0 || undefined}
            placeholder={t('e.g. Post a reel', 'Ex. Publicar vídeo')}
            className={fieldClass}
            autoFocus={isNew}
          />
          <Problem messages={messagesFor('name')} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t('Tag', 'Etiqueta')}</span>
          <TagPicker value={tag} tags={tags} onChange={setTag} />
          <Problem messages={messagesFor('tag')} />
        </div>
      </div>

      {/* Colour and icon */}
      <div className="flex flex-col gap-1">
        <span id={`${ids.name}-colour`} className="text-sm font-medium">
          {t('Colour', 'Cor')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby={`${ids.name}-colour`}
          className="flex flex-wrap gap-2"
        >
          {SWATCHES.map((s) => (
            <button
              key={s.hex}
              type="button"
              role="radio"
              aria-checked={color === s.hex}
              aria-label={s.name}
              onClick={() => setColor(s.hex)}
              className={cn(
                'focus-visible:ring-ring/50 size-7 rounded-full outline-none focus-visible:ring-[3px]',
                color === s.hex && 'ring-foreground ring-2 ring-offset-2 ring-offset-(--card)',
              )}
              style={{ backgroundColor: s.hex }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span id={`${ids.name}-icon`} className="text-sm font-medium">
          {t('Icon', 'Ícone')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby={`${ids.name}-icon`}
          className="flex flex-wrap gap-1"
        >
          {ICONS.map(({ name: iconName, label, Icon }) => (
            <button
              key={iconName}
              type="button"
              role="radio"
              aria-checked={icon === iconName}
              aria-label={label}
              onClick={() => setIcon(iconName)}
              className={cn(
                'hover:bg-accent focus-visible:ring-ring/50 grid size-8 place-items-center rounded-md border border-transparent outline-none focus-visible:ring-[3px]',
                icon === iconName && 'border-current',
              )}
              style={icon === iconName ? { color } : undefined}
            >
              <Icon aria-hidden className="size-4" />
            </button>
          ))}
        </div>
      </div>

      {/* Steps */}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t('Steps', 'Etapas')}</h3>
        <StepsEditor
          steps={steps}
          openKeys={openKeys}
          removed={removed}
          problems={stepProblems}
          onChange={setSteps}
          onOpen={openStep}
          onAdd={addStep}
          onRemove={removeStep}
          onUndoRemove={undoRemove}
        />
        <Problem messages={messagesFor('steps')} />
        {!stepsDone && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            disabled={steps.length === 0}
            onClick={() => setStepsDone(true)}
          >
            {t('Done with steps', 'Finalizar etapas')}
          </Button>
        )}
      </div>

      {/* Timing: shown once the steps are done */}
      {stepsDone && (
        <div className="flex flex-col gap-3 border-t pt-3">
          <p className="text-sm">
            <span className="text-muted-foreground">{t('Time to finish:', 'Tempo total:')} </span>
            <span className="font-medium">{describeMinutes(check.totalMinutes)}</span>
          </p>

          <div className="flex flex-col gap-1">
            <label htmlFor={ids.start} className="text-sm font-medium">
              {isNew ? t('First run', 'Primeira execução') : t('Next run', 'Próxima execução')}
            </label>
            <div className="flex gap-2">
              <input
                id={ids.start}
                type="date"
                aria-label={t('Run date', 'Data de início')}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-invalid={messagesFor('start').length > 0 || undefined}
                className={fieldClass}
              />
              <input
                type="time"
                aria-label={t('Run time', 'Hora de início')}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                aria-invalid={messagesFor('start').length > 0 || undefined}
                className={fieldClass}
              />
            </div>
            <Problem messages={messagesFor('start')} />
          </div>

          <div className="flex flex-col gap-1">
            <span id={ids.every} className="text-sm font-medium">
              {t('Time to repeat workflow', 'Intervalo de repetição')}
            </span>
            <div role="group" aria-labelledby={ids.every} className="flex items-center gap-2">
              <input
                aria-label={t('Repeat every (days)', 'Repetir a cada (dias)')}
                inputMode="numeric"
                value={everyDays}
                onChange={(e) => setEveryDays(e.target.value)}
                aria-invalid={messagesFor('interval').length > 0 || undefined}
                className={cn(fieldClass, 'w-16 text-right tabular-nums')}
              />
              <span className="text-muted-foreground text-sm">{t('days', 'dias')}</span>
              <input
                aria-label={t('Repeat every (hours)', 'Repetir a cada (horas)')}
                inputMode="numeric"
                value={everyHours}
                onChange={(e) => setEveryHours(e.target.value)}
                aria-invalid={messagesFor('interval').length > 0 || undefined}
                className={cn(fieldClass, 'w-16 text-right tabular-nums')}
              />
              <span className="text-muted-foreground text-sm">{t('hours', 'horas')}</span>
            </div>
            <Problem messages={messagesFor('interval')} />
          </div>
        </div>
      )}

      {/* Pause, delete, cancel, save */}
      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <PauseSwitch active={isActive} onChange={setIsActive} />
        {onDelete && <DeleteButton name={initial.name} onConfirm={onDelete} />}
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={cancel} disabled={saving}>
            {t('Cancel', 'Cancelar')}
          </Button>
          <Button type="button" onClick={save} disabled={saving}>
            {isNew ? t('Add workflow', 'Adicionar fluxo') : t('Save changes', 'Salvar alterações')}
          </Button>
        </div>
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {saveError}
        </p>
      )}

      <AlertDialog open={confirmBurst} onOpenChange={setConfirmBurst}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Are you sure?', 'Tem certeza?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Action not recommended due to short bursts of workflow: only',
                'Intervalo curto. Há apenas',
              )}{' '}
              {describeMinutes(Math.max(gapMinutes, 0))}{' '}
              {t(
                'between the end of one run and the start of the next.',
                'entre o fim de uma execução e o início da próxima.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Go back', 'Voltar')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void submit()}>
              {t('Save anyway', 'Salvar mesmo assim')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Discard changes?', 'Descartar alterações?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {isNew ? 'This workflow' : `Your changes to ${initial.name}`}{' '}
              {t("won't be saved.", 'não será salvo.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Keep editing', 'Continuar editando')}</AlertDialogCancel>
            <AlertDialogAction onClick={onCancel}>{t('Discard', 'Descartar')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

/** On while the workflow starts runs; off while paused. */
function PauseSwitch({
  active,
  onChange,
}: {
  active: boolean
  onChange: (active: boolean) => void
}): JSX.Element {
  const t = useText()

  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={t('Active', 'Ativo')}
      onClick={() => onChange(!active)}
      className="focus-visible:ring-ring/50 flex items-center gap-2 rounded-md text-sm outline-none focus-visible:ring-[3px]"
    >
      <span
        aria-hidden
        className={cn(
          'relative h-5 w-9 rounded-full transition-colors',
          active ? 'bg-emerald-600' : 'bg-muted-foreground/40',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform',
            active && 'translate-x-4',
          )}
        />
      </span>
      {active ? t('Active', 'Ativo') : t('Paused: starts no new runs', 'Pausado')}
    </button>
  )
}

function DeleteButton({ name, onConfirm }: { name: string; onConfirm: () => void }): JSX.Element {
  const t = useText()

  const [open, setOpen] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-red-700 hover:text-red-800 dark:text-red-400"
      >
        <Trash aria-hidden /> {t('Delete workflow', 'Excluir fluxo')}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('Delete “', 'Excluir “')}
            {name}”?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              'It stops starting runs and leaves this list. A run open now still finishes, and its history is kept. You can undo right after.',
              'O fluxo sai da lista e não inicia novas execuções. A execução atual continua e o histórico é preservado. Você pode desfazer em seguida.',
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('Keep it', 'Manter')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive hover:bg-destructive/90 text-white"
          >
            {t('Delete', 'Excluir')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * The tag box (KAN-63): click or right-click opens the menu: the tags in use,
 * "No tag", and "New tag…", which turns the box into a field (Enter keeps
 * it, Esc goes back). Tags only exist on workflows, so a new one is created
 * by saving this workflow with it.
 */
function TagPicker({
  value,
  tags,
  onChange,
}: {
  value: string | null
  tags: string[]
  onChange: (tag: string | null) => void
}): JSX.Element {
  const t = useText()

  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [text, setText] = useState('')
  const choices = value !== null && !tags.includes(value) ? [...tags, value].sort() : tags

  if (creating) {
    return (
      <input
        aria-label={t('New tag name', 'Nome da etiqueta')}
        autoFocus
        value={text}
        placeholder={t('New tag', 'Nova etiqueta')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (text.trim() !== '') onChange(text.trim())
            setCreating(false)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setCreating(false)
          }
        }}
        onBlur={() => setCreating(false)}
        className={cn(fieldClass, 'w-44')}
      />
    )
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={`Tag: ${value ?? t('No tag', 'Sem etiqueta')}`}
          onContextMenu={(e) => {
            e.preventDefault()
            setOpen(true)
          }}
          className="w-44 justify-between font-normal"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Tag aria-hidden className="text-muted-foreground" />
            <span className={cn('truncate', value === null && 'text-muted-foreground')}>
              {value ?? t('No tag', 'Sem etiqueta')}
            </span>
          </span>
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-52"
        onCloseAutoFocus={(e) => {
          if (creating) e.preventDefault()
        }}
      >
        <DropdownMenuRadioGroup
          value={value ?? ''}
          onValueChange={(v) => onChange(v === '' ? null : v)}
        >
          {choices.map((t) => (
            <DropdownMenuRadioItem key={t} value={t}>
              {t}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem value="">{t('No tag', 'Sem etiqueta')}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            setText('')
            setCreating(true)
          }}
        >
          {t('New tag…', 'Nova etiqueta…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
