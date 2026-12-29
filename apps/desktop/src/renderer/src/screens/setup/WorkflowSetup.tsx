import { connectionText } from '../../app/connectionText'
import { rejectionText } from '../../app/rejectionText'
import { useText } from '../../app/timeFormat'
import { useTimeFormat } from '../../app/timeFormat'
/**
 * The Workflow setup screen (KAN-30): every workflow, an "Add new workflow"
 * button (top right), a search bar (KAN-33) with "Filter by" on its right
 * (KAN-32), and a pen on each row to edit it (KAN-35).
 *
 * One editor at a time: while one is open, the other pens and "Add" are
 * disabled. Deleting archives the workflow and offers Undo, which stays at
 * least 10 seconds and then until the next thing you do.
 */
import type {
  Connection,
  LiveState,
  SaveWorkflowResult,
  WorkflowDraft,
  WriteResult,
} from '@weft/shared'
import { ArrowUpDown, Pencil, Plus, Search, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type JSX } from 'react'
import { Button } from '../../components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { cn } from '../../lib/utils'
import { deleteWorkflow, restoreWorkflow, saveWorkflow, useLiveStore } from '../../state/liveStore'
import { formatMinutes } from '../live/model'
import { useNow } from '../live/useNow'
import { iconFor } from './catalog'
import {
  DEFAULT_SORT,
  SORTS,
  buildSetupRows,
  draftFrom,
  formatEvery,
  formatNextStart,
  matchesSearch,
  newDraft,
  sortRows,
  tagsIn,
  type SetupRow,
  type SortId,
} from './model'
import { WorkflowEditor } from './WorkflowEditor'

/** How long the Undo after a delete stays, at least. After that it goes at the next action. */
export const UNDO_MIN_MS = 10_000

/** The screen, wired to the live store and the clock. */
export function WorkflowSetup(): JSX.Element {
  const state = useLiveStore((s) => s.state)
  const connection = useLiveStore((s) => s.connection)
  const now = useNow(state?.clock)
  return (
    <WorkflowSetupView
      state={state}
      connection={connection}
      now={now}
      onSave={saveWorkflow}
      onDelete={deleteWorkflow}
      onRestore={restoreWorkflow}
    />
  )
}

type Editing = { mode: 'new' } | { mode: 'edit'; workflowId: string } | null

interface Undo {
  workflowId: string
  name: string
  /** Past the minimum time: the next action dismisses it. */
  ripe: boolean
}

/** The screen itself, from plain inputs. */
export function WorkflowSetupView({
  state,
  connection,
  now,
  onSave,
  onDelete,
  onRestore,
  undoMinMs = UNDO_MIN_MS,
}: {
  state: LiveState | null
  connection: Connection
  now: number
  onSave: (draft: WorkflowDraft) => Promise<SaveWorkflowResult>
  onDelete: (workflowId: string) => Promise<WriteResult>
  onRestore: (workflowId: string) => Promise<WriteResult>
  /** How long Undo stays at least. Tests shorten it. */
  undoMinMs?: number
}): JSX.Element {
  const t = useText()

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortId>(DEFAULT_SORT)
  const [editing, setEditing] = useState<Editing>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const undoRef = useRef<HTMLDivElement>(null)

  // Undo: ripe after the minimum time...
  useEffect(() => {
    if (!undo || undo.ripe) return
    const id = setTimeout(() => setUndo((u) => (u ? { ...u, ripe: true } : u)), undoMinMs)
    return () => clearTimeout(id)
  }, [undo, undoMinMs])

  // ...then gone at the next click or key press anywhere but on it.
  useEffect(() => {
    if (!undo?.ripe) return
    const dismiss = (event: Event): void => {
      if (undoRef.current?.contains(event.target as Node)) return
      setUndo(null)
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', dismiss, true)
    }
  }, [undo?.ripe])

  if (!state) {
    return (
      <section className="mx-auto max-w-4xl">
        <h1 className="sr-only">{t('Workflow setup', 'Configurar fluxos')}</h1>
        <p className="text-muted-foreground">
          {connection.status === 'offline'
            ? connectionText(connection.reason, t)
            : t('Connecting…', 'Conectando…')}
        </p>
      </section>
    )
  }

  const allRows = buildSetupRows(state, now)
  const rows = sortRows(
    allRows.filter((row) => matchesSearch(row.workflow.name, query)),
    sort,
  )
  const tags = tagsIn(state.workflows.filter((wf) => wf.deletedAt === null))
  const sortLabel = SORTS.find((s) => s.id === sort)?.label ?? ''

  async function save(draft: WorkflowDraft): Promise<SaveWorkflowResult> {
    const result = await onSave(draft)
    if (result.ok) setEditing(null)
    return result
  }

  async function remove(row: SetupRow): Promise<void> {
    setEditing(null)
    setError(null)
    const result = await onDelete(row.workflow.id)
    if (result.ok) setUndo({ workflowId: row.workflow.id, name: row.workflow.name, ripe: false })
    else {
      const reason = rejectionText(result.code, result.message, t)
      setError(
        t(
          `Couldn't delete ${row.workflow.name}: ${reason}. Nothing was changed.`,
          `Não foi possível excluir ${row.workflow.name}: ${reason}. Nada foi alterado.`,
        ),
      )
    }
  }

  async function restore(): Promise<void> {
    if (!undo) return
    const result = await onRestore(undo.workflowId)
    if (result.ok) setUndo(null)
    else {
      const reason = rejectionText(result.code, result.message, t)
      setError(
        t(
          `Couldn't restore ${undo.name}: ${reason}.`,
          `Não foi possível restaurar ${undo.name}: ${reason}.`,
        ),
      )
    }
  }

  const editor = (row: SetupRow | null): JSX.Element => (
    <WorkflowEditor
      key={row?.workflow.id ?? 'new'}
      initial={row ? draftFrom(row) : newDraft(now, state.workflows)}
      tags={tags}
      now={now}
      hasOpenRun={row?.hasOpenRun ?? false}
      onSave={save}
      onCancel={() => setEditing(null)}
      onDelete={row ? () => void remove(row) : undefined}
    />
  )

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4">
      {connection.status === 'offline' && (
        <p role="alert" className="rounded-md border border-amber-400 p-3 text-sm">
          {t(
            'Offline. Reconnect to make changes.',
            'Sem conexão. Reconecte-se para fazer alterações.',
          )}
        </p>
      )}
      <h1 className="sr-only">{t('Workflow setup', 'Configurar fluxos')}</h1>

      <div className="flex justify-end">
        <Button
          type="button"
          onClick={() => setEditing({ mode: 'new' })}
          disabled={editing !== null || connection.status === 'offline'}
          className="bg-blue-600 text-white hover:bg-blue-700"
        >
          <Plus aria-hidden /> {t('Add new workflow', 'Adicionar fluxo')}
        </Button>
      </div>

      <div className="flex gap-2">
        <label className="border-input bg-background focus-within:ring-ring/50 flex h-9 flex-1 items-center gap-2 rounded-md border px-3 focus-within:ring-[3px]">
          <Search aria-hidden className="text-muted-foreground size-4" />
          <input
            type="search"
            aria-label={t('Search workflows', 'Pesquisar fluxos')}
            placeholder={t('Search workflows…', 'Pesquisar fluxos…')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" aria-label={`Filter by: ${sortLabel}`}>
              <ArrowUpDown aria-hidden /> {t('Filter by', 'Filtrar por')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortId)}>
              {SORTS.map((s) => (
                <DropdownMenuRadioItem key={s.id} value={s.id}>
                  {t(
                    s.label,
                    {
                      next_asc: 'Início mais próximo',
                      next_desc: 'Início mais distante',
                      created_desc: 'Mais recentes',
                      created_asc: 'Mais antigos',
                      steps_desc: 'Mais etapas',
                      steps_asc: 'Menos etapas',
                    }[s.id],
                  )}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {error}
        </p>
      )}

      {editing?.mode === 'new' && editor(null)}

      {allRows.length === 0 && editing === null && (
        <p className="text-muted-foreground py-12 text-center">
          {t('No workflows yet. Add one to get started.', 'Adicione um fluxo para começar.')}
        </p>
      )}
      {allRows.length > 0 && rows.length === 0 && (
        <p className="text-muted-foreground py-12 text-center">
          {t('No workflow matches “', 'Nenhum fluxo corresponde a “')}
          {query}”.
        </p>
      )}

      {rows.length > 0 && (
        <ul aria-label={t('Workflows', 'Fluxos')} className="flex flex-col gap-2">
          {rows.map((row) =>
            editing?.mode === 'edit' && editing.workflowId === row.workflow.id ? (
              <li key={row.workflow.id}>{editor(row)}</li>
            ) : (
              <WorkflowRow
                key={row.workflow.id}
                row={row}
                now={now}
                disabled={editing !== null || connection.status === 'offline'}
                onEdit={() => {
                  setError(null)
                  setEditing({ mode: 'edit', workflowId: row.workflow.id })
                }}
              />
            ),
          )}
        </ul>
      )}

      {undo && (
        <div
          ref={undoRef}
          role="status"
          className="bg-popover text-popover-foreground fixed bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md border px-4 py-2 text-sm shadow-md"
        >
          “{undo.name}
          {t('” deleted', '” excluído')}
          <button
            type="button"
            onClick={() => void restore()}
            className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
          >
            <Undo2 aria-hidden className="size-4" /> {t('Undo', 'Desfazer')}
          </button>
        </div>
      )}
    </section>
  )
}

/** One workflow: colour stripe, icon, name, tag, steps and total, interval, next start, pen. */
function WorkflowRow({
  row,
  now,
  disabled,
  onEdit,
}: {
  row: SetupRow
  now: number
  disabled: boolean
  onEdit: () => void
}): JSX.Element {
  const t = useText()

  const { workflow, steps, totalMinutes } = row
  const { format } = useTimeFormat()
  const Icon = iconFor(workflow.icon)
  const paused = !workflow.isActive

  return (
    <li
      aria-label={workflow.name}
      data-paused={paused || undefined}
      className="bg-card relative flex items-center gap-3 overflow-hidden rounded-lg border py-3 pr-3 pl-5"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ backgroundColor: workflow.color }}
      />
      <span
        aria-hidden
        className={cn('grid size-8 shrink-0 place-items-center rounded-md', paused && 'opacity-50')}
        style={{ color: workflow.color, backgroundColor: `${workflow.color}1a` }}
      >
        <Icon className="size-4" />
      </span>
      <div className={cn('flex min-w-0 flex-1 items-center gap-3', paused && 'opacity-60')}>
        <span className="w-44 shrink-0 truncate font-medium">{workflow.name}</span>
        <span className="w-28 shrink-0 truncate text-xs">
          {workflow.tag !== null && (
            <span className="bg-muted rounded-full px-2 py-0.5">{workflow.tag}</span>
          )}
        </span>
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
          {steps.length} {steps.length === 1 ? t('step', 'etapa') : t('steps', 'etapas')} ·{' '}
          {formatMinutes(totalMinutes)} ·{' '}
          {formatEvery(workflow.loopIntervalMinutes).replace(/^every /, t('every ', 'a cada '))}
        </span>
        <span className="w-32 shrink-0 text-right text-sm">
          {paused ? (
            <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs font-medium">
              {t('Paused', 'Pausado')}
            </span>
          ) : (
            <span className="text-muted-foreground">
              {t('next', 'próximo')} {formatNextStart(workflow.nextStartAt, now, format)}
            </span>
          )}
        </span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t(`Edit ${workflow.name}`, `Editar ${workflow.name}`)}
        disabled={disabled}
        onClick={onEdit}
      >
        <Pencil aria-hidden />
      </Button>
    </li>
  )
}
