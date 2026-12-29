import { Usage } from './Usage'
import { useState } from 'react'
import { connectionText } from '../app/connectionText'
import type { WorkflowChange, WorkflowChangeKind } from '@weft/shared'
import { useLiveStore, saveWorkflow, restoreWorkflow } from '../state/liveStore'
import { useText, useTimeFormat, displayDate, clockTime } from '../app/timeFormat'
import { rejectionText } from '../app/rejectionText'
import { Button } from '../components/ui/button'
import { buildSetupRows, draftFrom } from './setup/model'

const names: Record<WorkflowChangeKind, [string, string]> = {
  workflow_created: ['Created', 'Criado'],
  workflow_edited: ['Edited', 'Editado'],
  workflow_deleted: ['Archived', 'Arquivado'],
  workflow_restored: ['Restored', 'Restaurado'],
  workflow_paused: ['Paused', 'Pausado'],
  workflow_resumed: ['Resumed', 'Retomado'],
  step_added: ['Step added', 'Etapa adicionada'],
  step_removed: ['Step removed', 'Etapa removida'],
  step_renamed: ['Step renamed', 'Etapa renomeada'],
  step_retimed: ['Duration changed', 'Duração alterada'],
  step_moved: ['Step moved', 'Etapa movida'],
}
export function History() {
  const t = useText()
  const { format } = useTimeFormat()
  const { state, connection } = useLiveStore()
  const [schema, setSchema] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = state ? buildSetupRows(state, state.generatedAt) : []
  const workflows = [...rows.map((r) => r.workflow), ...(state?.archived ?? [])]
  const changes = state?.changes ?? []
  const canWrite = connection.status === 'live' && !busy
  async function recover(id: string, entry?: WorkflowChange) {
    setBusy(true)
    setError('')
    try {
      const row = rows.find((r) => r.workflow.id === id)
      if (entry && row) {
        const draft = draftFrom(row)
        draft.steps.splice(Number(entry.detail.position) - 1, 0, {
          id: entry.stepId,
          title: String(entry.detail.title),
          estimateMinutes: Number(entry.detail.estimateMinutes),
        })
        const result = await saveWorkflow(draft)
        if (!result.ok) setError(rejectionText(result.code, result.message, t))
      } else if (!entry) {
        const result = await restoreWorkflow(id)
        if (!result.ok) setError(rejectionText(result.code, result.message, t))
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-xl font-semibold">{t('History & usage', 'Histórico e uso')}</h1>
      <div className="flex gap-2">
        <Button
          variant={schema ? 'outline' : 'default'}
          aria-pressed={!schema}
          onClick={() => setSchema(false)}
        >
          {t('Runs', 'Execuções')}
        </Button>
        <Button
          variant={schema ? 'default' : 'outline'}
          aria-pressed={schema}
          onClick={() => setSchema(true)}
        >
          {t('Workflow schema', 'Estrutura dos fluxos')}
        </Button>
      </div>
      {state && !schema && <Usage state={state} />}
      {connection.status === 'offline' && (
        <p role="alert">{connectionText(connection.reason, t)}</p>
      )}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {!state && connection.status === 'connecting' && <p>{t('Connecting…', 'Conectando…')}</p>}
      {schema && state && !workflows.length && (
        <p>{t('No workflows yet.', 'Nenhum fluxo ainda.')}</p>
      )}
      {schema &&
        workflows.map((w) => {
          const row = rows.find((r) => r.workflow.id === w.id)
          const events = changes.filter((c) => c.workflowId === w.id)
          const removed = new Map(
            events.filter((c) => c.kind === 'step_removed').map((c) => [c.stepId, c.id]),
          )
          return (
            <article key={w.id} className="bg-card rounded-lg border p-4 text-sm">
              <header className="flex items-center justify-between gap-2">
                <strong>{w.name}</strong>
                {!row ? (
                  <Button disabled={!canWrite} variant="outline" onClick={() => void recover(w.id)}>
                    {t('Restore workflow', 'Restaurar fluxo')}
                  </Button>
                ) : (
                  !row.workflow.isActive && t('Paused', 'Pausado')
                )}
              </header>
              {!events.length && (
                <p className="text-muted-foreground mt-2">
                  {t('No changes recorded.', 'Sem alterações registradas.')}
                </p>
              )}
              <ol>
                {events.map((c) => {
                  const d = c.detail
                  const restorable =
                    row &&
                    c.kind === 'step_removed' &&
                    removed.get(c.stepId) === c.id &&
                    !row.steps.some((s) => s.id === c.stepId)
                  return (
                    <li key={c.id} className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
                      <time className="text-muted-foreground">
                        {displayDate(c.at)} · {clockTime(c.at, format)}
                      </time>
                      <span className="flex-1">
                        {d.restored ? t('Step restored', 'Etapa restaurada') : t(...names[c.kind])}{' '}
                        ·{' '}
                        {d.title ??
                          d.name ??
                          d.field ??
                          events.find((e) => e.stepId === c.stepId && e.kind === 'step_added')
                            ?.detail.title}
                        {'from' in d && ` ${String(d.from)} → ${String(d.to)}`}
                        {d.estimateMinutes && ` · ${d.estimateMinutes} min`}
                      </span>
                      {restorable && (
                        <Button
                          disabled={!canWrite}
                          variant="outline"
                          onClick={() => void recover(w.id, c)}
                        >
                          {t('Restore step', 'Restaurar etapa')}
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ol>
            </article>
          )
        })}
    </section>
  )
}
