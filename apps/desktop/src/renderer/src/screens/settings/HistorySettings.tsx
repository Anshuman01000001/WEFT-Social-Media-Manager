import { useEffect, useState } from 'react'
import type { CleanupGroup, HistoryStatus } from '@weft/shared'
import {
  CLEANUP_GROUPS,
  LONG_AGO_MAX_DAYS,
  LONG_AGO_MIN_DAYS,
  formatBytes,
  isLongAgoDaysValid,
} from '@weft/shared'
import { useText } from '../../app/timeFormat'
import { useLiveStore } from '../../state/liveStore'
import { Button } from '../../components/ui/button'

/**
 * The history section of the settings screen (KAN-69).
 *
 * The budget is fixed and shown read-only. What the user sets is the order
 * the cleanup takes its groups in, how long ago a deletion has to be before
 * it counts as "a long time" ago, and which workflows automatic cleanup never
 * touches.
 */

const groupLabels: Record<CleanupGroup, [string, string]> = {
  'deleted-long-ago': ['Deleted a long time ago', 'Excluídos há muito tempo'],
  deleted: ['Other deleted workflows', 'Outros fluxos excluídos'],
  active: ['Oldest records of active workflows', 'Registros antigos de fluxos ativos'],
}

export function HistorySettings() {
  const t = useText()
  const { state, source } = useLiveStore()
  const [status, setStatus] = useState<HistoryStatus>()
  const [days, setDays] = useState('')
  const [order, setOrder] = useState<CleanupGroup[]>([...CLEANUP_GROUPS])
  const [protectedIds, setProtectedIds] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.weft
      ?.historyRetention?.()
      .then((answer) => {
        if (!answer) return
        setStatus(answer)
        setDays(String(answer.retention.longAgoDays))
        setOrder([...answer.retention.cleanupOrder])
        setProtectedIds([...answer.retention.protectedWorkflowIds])
      })
      .catch(() => undefined)
  }, [])

  const workflows = [...(state?.workflows ?? []), ...(state?.archived ?? [])]
  const move = (index: number, by: number) => {
    const next = [...order]
    const to = index + by
    const [moved] = next.splice(index, 1)
    if (!moved || to < 0 || to >= next.length + 1) return
    next.splice(to, 0, moved)
    setOrder(next)
  }

  async function save() {
    const value = Number(days)
    if (!isLongAgoDaysValid(value)) {
      setMessage(
        t(
          `"A long time" must be between ${LONG_AGO_MIN_DAYS} and ${LONG_AGO_MAX_DAYS} days.`,
          `"Há muito tempo" deve ficar entre ${LONG_AGO_MIN_DAYS} e ${LONG_AGO_MAX_DAYS} dias.`,
        ),
      )
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const ok = await window.weft?.saveHistoryRetention?.({
        longAgoDays: value,
        cleanupOrder: order,
        protectedWorkflowIds: protectedIds,
      })
      setMessage(ok ? t('Saved.', 'Salvo.') : t('Could not save.', 'Não foi possível salvar.'))
    } catch {
      setMessage(t('Could not save.', 'Não foi possível salvar.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-card grid gap-4 rounded-lg border p-5 text-sm">
      <h2 className="text-base font-semibold">{t('History', 'Histórico')}</h2>
      {!status ? (
        <p className="text-muted-foreground">
          {source?.kind === 'sample'
            ? t(
                'The history budget belongs to the Worker.',
                'O orçamento do histórico pertence ao Worker.',
              )
            : t(
                'Connect to the Worker to see the history budget.',
                'Conecte-se ao Worker para ver o orçamento do histórico.',
              )}
        </p>
      ) : (
        <>
          <p>
            {t('History budget', 'Orçamento do histórico')} ·{' '}
            <strong>
              {formatBytes(status.usedBytes)} {t('of', 'de')} {formatBytes(status.budgetBytes)}
            </strong>
          </p>
          {status.blocked && (
            <p role="alert" className="text-red-600">
              {t(
                'The history is full and nothing can be cleaned up. No new history is being written.',
                'O histórico está cheio e não há o que limpar. Nenhum histórico novo está sendo gravado.',
              )}
            </p>
          )}
          <div>
            <p className="font-medium">{t('Cleanup order', 'Ordem da limpeza')}</p>
            <ol className="mt-1 grid gap-1">
              {order.map((group, index) => (
                <li key={group} className="flex items-center gap-2">
                  <span className="flex-1">{t(...groupLabels[group])}</span>
                  <Button
                    variant="outline"
                    disabled={index === 0}
                    aria-label={t('Move up', 'Mover para cima')}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="outline"
                    disabled={index === order.length - 1}
                    aria-label={t('Move down', 'Mover para baixo')}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </Button>
                </li>
              ))}
            </ol>
          </div>
          <label>
            {t('"A long time" (days)', '"Há muito tempo" (dias)')}
            <input
              type="number"
              min={LONG_AGO_MIN_DAYS}
              max={LONG_AGO_MAX_DAYS}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </label>
          <div>
            <p className="font-medium">{t('Protected workflows', 'Fluxos protegidos')}</p>
            <p className="text-muted-foreground">
              {t(
                'Automatic cleanup never removes the history of a protected workflow.',
                'A limpeza automática nunca remove o histórico de um fluxo protegido.',
              )}
            </p>
            <ul className="mt-1 grid gap-1">
              {workflows.map((w) => (
                <li key={w.id}>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={protectedIds.includes(w.id)}
                      onChange={(e) =>
                        setProtectedIds((ids) =>
                          e.target.checked ? [...ids, w.id] : ids.filter((id) => id !== w.id),
                        )
                      }
                    />
                    {w.name}
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => void save()}>
              {t('Save history settings', 'Salvar configurações do histórico')}
            </Button>
          </div>
          <p role="status" className="text-muted-foreground">
            {busy ? t('Working…', 'Aguarde…') : message}
          </p>
        </>
      )}
    </section>
  )
}
