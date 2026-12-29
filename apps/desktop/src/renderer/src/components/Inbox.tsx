import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CleanupPlan } from '@weft/shared'
import { formatBytes } from '@weft/shared'
import { useLiveStore } from '../state/liveStore'
import { useTimeFormat, useText, clockTime, displayDate } from '../app/timeFormat'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './ui/dropdown-menu'
import { Button } from './ui/button'

export function Inbox() {
  const t = useText()
  const { format } = useTimeFormat()
  const items = useLiveStore((s) => s.state?.notifications)
  const [seen, setSeen] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem('weft-seen') ?? '[]'),
  )
  const [open, setOpen] = useState(false)
  // The history budget's warning offers a cleanup, and shows what it would
  // remove before it does (KAN-68).
  const [plan, setPlan] = useState<CleanupPlan>()
  const [cleaning, setCleaning] = useState(false)
  async function preview() {
    const result = await window.weft?.cleanupHistory?.('preview')
    if (result) setPlan(result)
  }
  async function cleanUp() {
    setCleaning(true)
    await window.weft?.cleanupHistory?.('run')
    setCleaning(false)
    setPlan(undefined)
  }
  const visible = (items ?? [])
    .filter((n) => n.channel !== 'os')
    .sort((a, b) => b.createdAt - a.createdAt)
  const count = visible.filter((n) => !seen.includes(n.id)).length
  useEffect(() => {
    const ids = items?.filter((n) => n.channel === 'in_app' && n.pending).map((n) => n.id)
    if (ids?.length) void window.weft?.ack?.(ids).catch(() => false)
  }, [items])
  useEffect(() => {
    if (!open || !items) return
    const ids = items.filter((n) => n.channel !== 'os').map((n) => n.id)
    setSeen(ids)
    localStorage.setItem('weft-seen', JSON.stringify(ids))
  }, [open, items])
  const labels: Record<string, string> = {
    run_started: t('Workflow started', 'Fluxo iniciado'),
    step_overdue: t('Step overdue', 'Etapa atrasada'),
    run_completed: t('Workflow completed', 'Fluxo concluído'),
    run_timed_out: t('Workflow timed out', 'Prazo encerrado'),
    early_completion: t('Completed early', 'Concluída antes do prazo'),
    history_warning: t('History is filling up', 'O histórico está enchendo'),
    history_cleanup: t('History was cleaned up', 'O histórico foi limpo'),
    history_blocked: t('History is full', 'O histórico está cheio'),
  }
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={t('Notifications', 'Notificações')}
          className="hover:bg-accent relative rounded-md p-2"
        >
          <Bell className="size-4" />
          {count > 0 && (
            <span className="absolute -top-1 -right-1 rounded-full bg-red-600 px-1 text-xs text-white">
              {count}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-80 overflow-auto p-2 text-sm">
        {!visible.length && (
          <p className="text-muted-foreground p-2">
            {t('No notifications yet.', 'Sem notificações.')}
          </p>
        )}
        {visible.map((n) => (
          <div
            key={n.id}
            className={n.failed ? 'rounded-md bg-red-500/10 p-2 text-red-600' : 'border-b p-2'}
          >
            <strong>
              {n.failed ? t('Email delivery failed', 'Falha no envio do e-mail') : labels[n.type]}
            </strong>
            <p>
              {n.workflow}
              {n.step && ' · ' + n.step}
            </p>
            {n.detail && <p>{n.detail}</p>}
            <small>
              {displayDate(n.createdAt)} · {clockTime(n.createdAt, format)}
            </small>
            {n.type === 'history_warning' && !plan && (
              <Button variant="outline" className="mt-1" onClick={() => void preview()}>
                {t('Clean up now', 'Limpar agora')}
              </Button>
            )}
            {plan && (
              <div className="mt-1">
                <p>
                  {plan.items.length
                    ? `${plan.items.length} ${t('to remove', 'a remover')} · ${formatBytes(plan.bytes)}`
                    : t('There is nothing to remove.', 'Não há nada para remover.')}
                </p>
                <Button
                  variant="outline"
                  disabled={cleaning || !plan.items.length}
                  onClick={() => void cleanUp()}
                >
                  {t('Yes, clean up', 'Sim, limpar')}
                </Button>
              </div>
            )}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
