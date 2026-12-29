import { Connect } from './Connect'
import { HistorySettings } from './settings/HistorySettings'
import { useEffect, useState } from 'react'
import { useText, useTimeFormat, clockTime, displayDate } from '../app/timeFormat'
import { useTarget } from '../state/targetStore'
import { useLiveStore } from '../state/liveStore'
import { Button } from '../components/ui/button'

const zones = Array.from(
  new Set([
    'UTC',
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...Intl.supportedValuesOf('timeZone'),
  ]),
)
export function Settings() {
  const t = useText()
  const { zone, format, order, language, theme } = useTimeFormat()
  const { source, state, connection } = useLiveStore()
  const target = useTarget()
  const [email, setEmail] = useState<string>()
  const [percent, setPercent] = useState<string>()
  const [login, setLogin] = useState<boolean | null>(null)
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.weft
      ?.version?.()
      .then(setVersion)
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    void window.weft
      ?.login?.()
      .then(setLogin)
      .catch(() => setLogin(null))
  }, [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const recipientEmail = email ?? state?.settings.recipientEmail ?? ''
  const threshold =
    percent ?? String(Math.round((state?.settings.rewardThresholdRatio ?? 0.3) * 100))
  const online = connection.status === 'live'
  async function save(test: boolean) {
    const value = {
      recipientEmail: recipientEmail.trim(),
      rewardThresholdRatio: Number(threshold) / 100,
    }
    setBusy(true)
    setMessage('')
    try {
      if (source?.kind === 'sample' && !test) {
        source.updateSettings?.(value)
        localStorage.setItem('weft-sample-mail', JSON.stringify(value))
      } else if (!(await window.weft?.settings?.(value, test))) throw new Error()
      setMessage(
        test
          ? t('Test email sent.', 'E-mail de teste enviado.')
          : t('Settings saved.', 'Configurações salvas.'),
      )
    } catch {
      setMessage(
        t(
          'Unable to confirm delivery or save. Check your connection and email configuration.',
          'Não foi possível confirmar o envio ou salvar. Verifique a conexão e o e-mail.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  const now = Date.now()
  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-xl font-semibold">{t('General settings', 'Configurações gerais')}</h1>
      <div className="bg-card grid gap-4 rounded-lg border p-5 text-sm sm:grid-cols-2 [&_select]:mt-1 [&_select]:block [&_select]:w-full [&_select]:rounded-md [&_select]:border [&_select]:bg-background [&_select]:p-2">
        <label>
          {t('Appearance', 'Aparência')}
          <select
            value={theme}
            onChange={(e) => useTimeFormat.setState({ theme: e.target.value as typeof theme })}
          >
            <option value="system">{t('System', 'Sistema')}</option>
            <option value="light">{t('Light', 'Claro')}</option>
            <option value="dark">{t('Dark', 'Escuro')}</option>
          </select>
        </label>
        <label>
          {t('Language', 'Idioma')}
          <select
            value={language}
            onChange={(e) =>
              useTimeFormat.setState({ language: e.target.value === 'pt' ? 'pt' : 'en' })
            }
          >
            <option value="en">English</option>
            <option value="pt">Português</option>
          </select>
        </label>
        <label>
          {t('Time zone (display only)', 'Fuso horário (apenas exibição)')}
          <select value={zone} onChange={(e) => useTimeFormat.setState({ zone: e.target.value })}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Date order', 'Ordem da data')}
          <select
            value={order}
            onChange={(e) => useTimeFormat.setState({ order: e.target.value as typeof order })}
          >
            <option value="DMY">DD/MM/YYYY</option>
            <option value="MDY">MM/DD/YYYY</option>
            <option value="YMD">YYYY-MM-DD</option>
          </select>
        </label>
        <label>
          {t('Time format', 'Formato de hora')}
          <select
            value={format}
            onChange={(e) =>
              useTimeFormat.setState({ format: e.target.value === '12' ? '12' : '24' })
            }
          >
            <option value="24">24 h</option>
            <option value="12">12 h (AM/PM)</option>
          </select>
        </label>
        <p className="text-muted-foreground">
          {displayDate(now)} · {clockTime(now, format)}
          {version && ` · v${version}`}
        </p>
      </div>
      {login !== null && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={login}
            onChange={(e) =>
              void window.weft
                ?.login?.(e.target.checked)
                .then(setLogin)
                .catch(() =>
                  setMessage(
                    t('Could not update login settings.', 'Erro ao atualizar o início automático.'),
                  ),
                )
            }
          />
          {t('Launch at login', 'Iniciar ao entrar')}
        </label>
      )}
      <form
        className="bg-card grid gap-4 rounded-lg border p-5 text-sm [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:rounded-md [&_input]:border [&_input]:p-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save(false)
        }}
      >
        <label>
          {t('Notification email', 'E-mail para notificações')}
          <input
            type="email"
            maxLength={254}
            value={recipientEmail}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          {t('Early reward threshold (%)', 'Limite de recompensa antecipada (%)')}
          <input
            type="number"
            min={0}
            max={100}
            required
            value={threshold}
            onChange={(e) => setPercent(e.target.value)}
          />
        </label>
        <div className="flex gap-2">
          <Button disabled={busy || !online}>{t('Save settings', 'Salvar configurações')}</Button>
          <Button
            variant="outline"
            type="button"
            disabled={!online || source?.kind === 'sample' || busy || !recipientEmail}
            onClick={(e) => {
              if (e.currentTarget.form?.reportValidity()) void save(true)
            }}
          >
            {t('Send test email', 'Enviar e-mail de teste')}
          </Button>
        </div>
        <p role="status" className="text-muted-foreground">
          {busy
            ? t('Working…', 'Aguarde…')
            : message ||
              (!online
                ? t('Connect to save or send email.', 'Conecte-se para salvar ou enviar e-mails.')
                : source?.kind === 'sample'
                  ? t(
                      'Sample mode saves locally. Email is disabled.',
                      'Modo de exemplo local. E-mail desativado.',
                    )
                  : '')}
        </p>
      </form>
      <HistorySettings />
      {source?.kind === 'cloud' && (
        <details>
          <summary className="cursor-pointer text-sm">
            {t('Worker connection', 'Conexão com o Worker')} ·{' '}
            {online ? t('Connected', 'Conectado') : 'Offline'}
            {target?.origin && (
              <>
                {' · '}
                <code className="font-mono break-all">{target.origin}</code>
              </>
            )}
          </summary>
          <Connect />
        </details>
      )}
    </section>
  )
}
