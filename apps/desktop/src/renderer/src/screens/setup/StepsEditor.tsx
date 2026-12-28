import { useText } from '../../app/timeFormat'
/**
 * The editor's "Steps" (KAN-31): a thick "+" bar adds a step; at most three
 * steps are open for editing at once (opening another folds the oldest into
 * a one-line summary); steps are reordered by dragging their handle (or with
 * the keyboard: focus the handle, Space, arrows, Space); × removes a step and
 * leaves an Undo line until the workflow is saved.
 */
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, Undo2, X } from 'lucide-react'
import type { JSX } from 'react'
import { cn } from '../../lib/utils'
import { formatMinutes } from '../live/model'
import { moveStep, stepMinutes, type EditorStep, type RemovedStep } from './model'

const inputClass =
  'border-input bg-background focus-visible:ring-ring/50 h-8 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px] aria-[invalid=true]:border-red-500'

export function StepsEditor({
  steps,
  openKeys,
  removed,
  problems,
  onChange,
  onOpen,
  onAdd,
  onRemove,
  onUndoRemove,
}: {
  steps: EditorStep[]
  /** The open steps' keys, oldest opened first. */
  openKeys: string[]
  removed: RemovedStep[]
  /** Problem messages by step index. */
  problems: Map<number, string[]>
  onChange: (steps: EditorStep[]) => void
  onOpen: (key: string) => void
  onAdd: () => void
  onRemove: (key: string) => void
  onUndoRemove: (removed: RemovedStep) => void
}): JSX.Element {
  const t = useText()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd({ active, over }: DragEndEvent): void {
    if (over) onChange(moveStep(steps, String(active.id), String(over.id)))
  }

  function update(key: string, patch: Partial<EditorStep>): void {
    onChange(steps.map((s) => (s.key === key ? { ...s, ...patch } : s)))
  }

  return (
    <div className="flex flex-col gap-2">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={steps.map((s) => s.key)} strategy={verticalListSortingStrategy}>
          <ol aria-label={t('Steps', 'Etapas')} className="flex flex-col gap-1.5">
            {steps.map((step, index) => (
              <SortableStep
                key={step.key}
                step={step}
                index={index}
                open={openKeys.includes(step.key)}
                problems={problems.get(index) ?? []}
                onOpen={() => onOpen(step.key)}
                onUpdate={(patch) => update(step.key, patch)}
                onRemove={() => onRemove(step.key)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      {removed.map((r) => (
        <p
          key={r.step.key}
          className="text-muted-foreground flex items-center gap-2 px-2 text-sm"
          role="status"
        >
          {t('Removed “', 'Removida “')}
          {r.step.title.trim() || `Step ${r.index + 1}`}”
          <button
            type="button"
            onClick={() => onUndoRemove(r)}
            className="text-foreground inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
          >
            <Undo2 aria-hidden className="size-3.5" /> {t('Undo', 'Desfazer')}
          </button>
        </p>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="border-muted-foreground/40 text-muted-foreground hover:border-foreground/60 hover:text-foreground focus-visible:ring-ring/50 flex h-10 w-full items-center justify-center gap-2 rounded-md border-2 border-dashed text-sm font-medium outline-none focus-visible:ring-[3px]"
      >
        <Plus aria-hidden className="size-5" strokeWidth={3} /> {t('Add step', 'Adicionar etapa')}
      </button>
    </div>
  )
}

function SortableStep({
  step,
  index,
  open,
  problems,
  onOpen,
  onUpdate,
  onRemove,
}: {
  step: EditorStep
  index: number
  open: boolean
  problems: string[]
  onOpen: () => void
  onUpdate: (patch: Partial<EditorStep>) => void
  onRemove: () => void
}): JSX.Element {
  const t = useText()

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.key })
  const n = index + 1
  const name = step.title.trim() || `Step ${n}`
  const minutes = stepMinutes(step)
  const invalid = problems.length > 0

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'bg-card flex flex-col gap-1 rounded-md border px-2 py-1.5',
        isDragging && 'relative z-10 shadow-lg',
        invalid && 'border-red-400 dark:border-red-800',
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t(`Drag ${name} to reorder`, `Arraste ${name} para reordenar`)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 cursor-grab touch-none rounded-sm outline-none focus-visible:ring-[3px] active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
        <span className="text-muted-foreground w-4 shrink-0 text-right text-sm tabular-nums">
          {n}
        </span>

        {open ? (
          <>
            <input
              aria-label={t(`Step ${n} name`, `Nome da etapa ${n}`)}
              aria-invalid={invalid || undefined}
              value={step.title}
              onChange={(e) => onUpdate({ title: e.target.value })}
              placeholder={t('Step name', 'Nome da etapa')}
              className={cn(inputClass, 'min-w-0 flex-1')}
            />
            <input
              aria-label={t(`Step ${n} hours`, `Horas da etapa ${n}`)}
              inputMode="numeric"
              value={step.hours}
              onChange={(e) => onUpdate({ hours: e.target.value })}
              className={cn(inputClass, 'w-12 text-right tabular-nums')}
            />
            <span className="text-muted-foreground text-sm">h</span>
            <input
              aria-label={t(`Step ${n} minutes`, `Minutos da etapa ${n}`)}
              inputMode="numeric"
              value={step.minutes}
              onChange={(e) => onUpdate({ minutes: e.target.value })}
              className={cn(inputClass, 'w-12 text-right tabular-nums')}
            />
            <span className="text-muted-foreground text-sm">min</span>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            aria-label={t(`Open step ${n}: ${name}`, `Abrir etapa ${n}: ${name}`)}
            className="hover:bg-accent/60 focus-visible:ring-ring/50 min-w-0 flex-1 truncate rounded-sm px-1 py-0.5 text-left text-sm outline-none focus-visible:ring-[3px]"
          >
            {name}
            <span className="text-muted-foreground">
              {' · '}
              {Number.isFinite(minutes) && minutes > 0 ? formatMinutes(minutes) : 'no length'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onRemove}
          aria-label={t(`Remove step ${n}`, `Remover etapa ${n}`)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px]"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {problems.map((message) => (
        <p key={message} className="pl-10 text-xs text-red-700 dark:text-red-400">
          {message}
        </p>
      ))}
    </li>
  )
}
