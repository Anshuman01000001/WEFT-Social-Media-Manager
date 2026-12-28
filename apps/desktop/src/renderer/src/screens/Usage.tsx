import type { LiveState, UsageRun, UsagePage } from '@weft/shared'
import { useEffect, useState } from 'react'
import { useText, useTimeFormat, displayDate, clockTime } from '../app/timeFormat'
import { useLiveStore } from '../state/liveStore'
import { Button } from '../components/ui/button'
import { useNow } from './live/useNow'
import { formatCountdown } from './live/model'
import {
  buildSetupRows,
  matchesSearch,
  sortRows,
  SORTS,
  DEFAULT_SORT,
  type SortId,
} from './setup/model'

function sampleRuns(state: LiveState): UsageRun[] {
  return state.runs.map((r) => ({
    ...r,
    duration:
      Math.max(
        r.scheduledStartAt,
        ...state.stepRuns.filter((s) => s.runId === r.id).map((s) => s.dueAt),
      ) - r.scheduledStartAt,
  }))
}
function samplePage(state: LiveState, id: string, status: string): UsagePage {
  const runs = sampleRuns(state)
    .filter((r) => r.workflowId === id)
    .sort((a, b) => a.scheduledStartAt - b.scheduledStartAt)
  const finished = runs.filter((r) => r.endedAt !== null)
  const passed = finished.filter((r) => r.status === 'completed').length
  return {
    stats: {
      total: runs.length,
      passed,
      failed: finished.length - passed,
      average: finished.length
        ? finished.reduce((sum, r) => sum + (r.endedAt ?? 0) - r.startedAt, 0) / finished.length
        : null,
    },
    runs: runs
      .map((r, i) => ({ ...r, sequence: i + 1 }))
      .filter((r) => status === 'all' || status === r.status)
      .reverse(),
    more: false,
  }
}
function useStamp() {
  const { format } = useTimeFormat()
  return (ms: number) => displayDate(ms) + ' ' + clockTime(ms, format)
}
function Timeline({
  id,
  name,
  state,
  back,
}: {
  id: string
  name: string
  state: LiveState
  back: () => void
}) {
  const t = useText()
  const stamp = useStamp()
  const sample = useLiveStore((s) => s.source?.kind === 'sample')
  const [page, setPage] = useState<UsagePage>()
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState('all')
  const [offset, setOffset] = useState(0)
  const now = useNow(state.clock)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = sample
          ? samplePage(state, id, status)
          : await window.weft?.history?.(id, status, offset)
        if (!result) throw Error()
        if (active) {
          setPage(result)
          setFailed(false)
        }
      } catch {
        if (active) setFailed(true)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [state, id, status, offset, sample])
  const labels = {
    running: t('Running', 'Em andamento'),
    completed: t('Completed', 'Concluído'),
    timed_out: t('Timed out', 'Prazo encerrado'),
  }
  const stats = page?.stats
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={back}>
          ← {t('All workflows', 'Todos os fluxos')}
        </Button>
        <h2 className="flex-1 font-semibold">{name}</h2>
        <select
          className="bg-background rounded-md border p-2 text-sm"
          aria-label={t('Run status', 'Estado da execução')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value)
            setOffset(0)
            setPage(undefined)
          }}
        >
          <option value="all">{t('All runs', 'Todas as execuções')}</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {failed ? (
        <p role="alert">
          {t('Reconnect to refresh history.', 'Reconecte-se para atualizar o histórico.')}
        </p>
      ) : (
        !page && <p>{t('Loading…', 'Carregando…')}</p>
      )}
      {stats && (
        <dl className="bg-card grid grid-cols-2 gap-3 rounded-lg border p-4 sm:grid-cols-4">
          {[
            [t('Total runs', 'Execuções'), stats.total],
            [labels.completed, stats.passed],
            [labels.timed_out, stats.failed],
            [
              t('Average duration', 'Duração média'),
              stats.average === null ? '—' : formatCountdown(stats.average),
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="text-xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {page?.runs.length === 0 && <p>{t('No matching runs.', 'Nenhuma execução encontrada.')}</p>}
      {page?.runs.map((r) => {
        const elapsed = (r.endedAt ?? now) - r.startedAt
        const difference = r.scheduledStartAt + r.duration - (r.endedAt ?? now)
        return (
          <article key={r.sequence} className="bg-card rounded-lg border p-4 text-sm">
            <strong>
              {name} #{r.sequence}
            </strong>{' '}
            · {labels[r.status]}
            <p>
              {stamp(r.startedAt)} → {r.endedAt === null ? '…' : stamp(r.endedAt)}
            </p>
            <p className="text-muted-foreground">
              {t('Elapsed', 'Duração')} {formatCountdown(elapsed)} · {t('Scheduled', 'Previsto')}{' '}
              {formatCountdown(r.duration)}
              {r.endedAt !== null && (
                <>
                  {' '}
                  ·{' '}
                  {difference === 0
                    ? t('At deadline', 'No prazo')
                    : formatCountdown(Math.abs(difference)) +
                      ' ' +
                      (difference > 0 ? t('early', 'antes') : t('late', 'depois'))}
                </>
              )}
            </p>
          </article>
        )
      })}
      <div className="flex justify-between">
        {offset > 0 && (
          <Button
            onClick={() => {
              setPage(undefined)
              setOffset(offset - 50)
            }}
          >
            {t('Newer', 'Mais recentes')}
          </Button>
        )}
        {page?.more && (
          <Button
            onClick={() => {
              setPage(undefined)
              setOffset(offset + 50)
            }}
          >
            {t('Older', 'Mais antigas')}
          </Button>
        )}
      </div>
    </div>
  )
}

export function Usage({ state }: { state: LiveState }) {
  const t = useText()
  const stamp = useStamp()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortId>(DEFAULT_SORT)
  const [selected, setSelected] = useState<string>()
  const now = useNow(state.clock)
  const rows = sortRows(
    buildSetupRows(state, now).filter((r) => matchesSearch(r.workflow.name, query)),
    sort,
  )
  const current = state.workflows.find((w) => w.id === selected)
  if (current)
    return (
      <Timeline
        id={current.id}
        name={current.name}
        state={state}
        back={() => setSelected(undefined)}
      />
    )
  const latest = state.latest ?? sampleRuns(state)
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <input
          className="min-w-0 flex-1 rounded-md border px-3"
          type="search"
          aria-label={t('Search workflows', 'Pesquisar fluxos')}
          placeholder={t('Search workflows…', 'Pesquisar fluxos…')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="bg-background rounded-md border p-2"
          aria-label={t('Filter by', 'Filtrar por')}
          value={sort}
          onChange={(e) => setSort(e.target.value as SortId)}
        >
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>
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
            </option>
          ))}
        </select>
      </div>
      {!rows.length && <p>{t('No matching workflows.', 'Nenhum fluxo encontrado.')}</p>}
      {rows.map(({ workflow: w }) => {
        const run = latest.find((r) => r.workflowId === w.id)
        const running = run?.status === 'running'
        return (
          <button
            key={w.id}
            aria-label={w.name}
            onClick={() => setSelected(w.id)}
            className="bg-card hover:bg-accent rounded-lg border border-l-4 p-4 text-left text-sm"
            style={{ borderLeftColor: w.color }}
          >
            <span className="flex flex-wrap justify-between gap-2">
              <strong>{w.name}</strong>
              <span
                className={
                  running
                    ? 'rounded-full bg-emerald-500/15 px-2 text-emerald-600 motion-safe:animate-pulse'
                    : 'bg-muted rounded-full px-2'
                }
              >
                {running
                  ? t('Running', 'Em andamento')
                  : w.isActive
                    ? t('Starting in ', 'Começa em ') +
                      formatCountdown(Math.max(0, w.nextStartAt - now))
                    : t('Paused', 'Pausado')}
              </span>
            </span>
            {run ? (
              <span className="block">
                {stamp(run.startedAt)} → {run.endedAt === null ? '…' : stamp(run.endedAt)}
                {run.endedAt !== null &&
                  ' · ' +
                    t('Automatic finish', 'Fim automático') +
                    ' ' +
                    (run.status === 'timed_out' ? t('yes', 'sim') : t('no', 'não'))}
              </span>
            ) : (
              <span>{t('No runs yet', 'Sem execuções')}</span>
            )}
            {run?.status === 'timed_out' && (
              <span className="block text-red-600">
                {t('Failed to complete previous workflow on ', 'A execução anterior expirou em ')}
                {stamp(run.endedAt ?? run.startedAt)}
              </span>
            )}
            {w.isActive && (
              <span className="text-muted-foreground block">
                {t('Next', 'Próxima')} · {stamp(w.nextStartAt)}
                {run &&
                  run.endedAt !== null &&
                  ' · ' + t('Gap ', 'Intervalo ') + formatCountdown(w.nextStartAt - run.endedAt)}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
