import { useState, useEffect, type FormEvent } from 'react'
import type { ConnectionTarget } from '@weft/shared'
import { useText } from '../app/timeFormat'
import { Button } from '../components/ui/button'

export function Connect() {
  const t = useText()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [target, setTarget] = useState<ConnectionTarget | null>(null)
  useEffect(() => {
    void window.weft?.state
      ?.target?.()
      .then(setTarget)
      .catch(() => setTarget(null))
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const password = form.elements.namedItem('key')
    if (password instanceof HTMLInputElement) password.value = ''
    setBusy(true)
    setError('')
    try {
      const result = await window.weft?.connect?.(String(data.get('url')), String(data.get('key')))
      if (result === 'locked')
        setError(
          t(
            'Unlock your OS keychain to save this connection.',
            'Desbloqueie o chaveiro do sistema para salvar a conexão.',
          ),
        )
      else if (result === 'pinned')
        setError(
          t(
            'This Worker is pinned by WEFT_API_URL. Unset it to use another one.',
            'Este Worker está fixado por WEFT_API_URL. Remova-o para usar outro.',
          ),
        )
      else if (result !== 'connected') throw Error()
      else setError(t('Connected.', 'Conectado.'))
    } catch {
      setError(
        t(
          'Check the Worker URL, API key and network connection.',
          'Verifique o endereço, a chave e a conexão.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  const pinned = target?.pinned === true
  return (
    <form
      className="bg-card mx-auto grid w-full max-w-md gap-4 rounded-lg border p-6 text-sm [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:rounded-md [&_input]:border [&_input]:bg-background [&_input]:p-2"
      onSubmit={(e) => void submit(e)}
    >
      <h1 className="text-xl font-semibold">{t('Connect to WEFT', 'Conectar ao WEFT')}</h1>
      <p className="text-muted-foreground">
        {target?.origin ? (
          <>
            {t('Using', 'Usando')} <code className="font-mono break-all">{target.origin}</code>
          </>
        ) : (
          t('No Worker configured yet.', 'Nenhum Worker configurado ainda.')
        )}
      </p>
      {pinned && (
        <p role="status" className="text-muted-foreground">
          {t(
            'WEFT_API_URL pinned this session. Unset it to choose another Worker.',
            'WEFT_API_URL fixou esta sessão. Remova-o para escolher outro Worker.',
          )}
        </p>
      )}
      <label>
        {t('Worker URL', 'URL do Worker')}
        <input
          name="url"
          type="url"
          required
          placeholder="https://…workers.dev"
          disabled={pinned}
        />
      </label>
      <label>
        {t('API key', 'Chave da API')}
        <input name="key" type="password" required autoComplete="off" disabled={pinned} />
      </label>
      <p className="text-muted-foreground">
        {t(
          'Use your own Worker address. Your operating system protects the saved key.',
          'Use seu próprio Worker. O sistema protege a chave salva.',
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy || pinned}>
        {busy ? t('Connecting…', 'Conectando…') : t('Connect', 'Conectar')}
      </Button>
    </form>
  )
}
