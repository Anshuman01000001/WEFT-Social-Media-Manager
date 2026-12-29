import type { ConnectionReason } from '@weft/shared'

type Translate = (english: string, portuguese: string) => string

/**
 * Why the app is offline, in the user's language.
 *
 * The main process says why, as a reason key. Only the renderer knows the
 * language, so only the renderer can say it in words.
 */
export function connectionText(reason: ConnectionReason, t: Translate): string {
  if (reason === 'needs-setup')
    return t('Connect to the Worker to continue.', 'Conecte-se ao Worker para continuar.')
  if (reason === 'load-failed')
    return t(
      'Could not load workflow data. Reopen WEFT to retry.',
      'Não foi possível carregar os fluxos. Reabra o WEFT para tentar de novo.',
    )
  if (reason === 'desktop-failed')
    return t(
      'Desktop connection failed. Reopen WEFT to retry.',
      'A conexão com o aplicativo falhou. Reabra o WEFT para tentar de novo.',
    )
  return t(
    'Unable to sync. Retrying automatically.',
    'Não foi possível sincronizar. Tentando novamente.',
  )
}
