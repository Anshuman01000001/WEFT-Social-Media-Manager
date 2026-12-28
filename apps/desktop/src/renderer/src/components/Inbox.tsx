import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLiveStore } from '../state/liveStore'
import { useTimeFormat, useText, clockTime, displayDate } from '../app/timeFormat'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './ui/dropdown-menu'

export function Inbox() {
  const t = useText()
  const { format } = useTimeFormat()
  const items = useLiveStore((s) => s.state?.notifications)
  const [seen, setSeen] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem('weft-seen') ?? '[]'),
  )
  const [open, setOpen] = useState(false)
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
            <small>
              {displayDate(n.createdAt)} · {clockTime(n.createdAt, format)}
            </small>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
