import type { RejectionCode } from '@weft/shared'

type Translate = (english: string, portuguese: string) => string

/**
 * Why a write was refused, in the user's language.
 *
 * The Worker answers with a code, not a sentence: it does not know the
 * user's language, the app does. So the app says it in words. A code the app
 * does not know falls back to the message as it arrived.
 */
export function rejectionText(
  code: RejectionCode | undefined,
  message: string,
  t: Translate,
): string {
  if (code === 'workflow-conflict')
    return t(
      'This workflow changed or is no longer available. Refresh and try again.',
      'Este fluxo mudou ou não está mais disponível. Atualize e tente de novo.',
    )
  if (code === 'step-unavailable')
    return t('This step is no longer available.', 'Esta etapa não está mais disponível.')
  if (code === 'invalid-draft')
    return t(
      'The Worker refused this workflow. Check the fields and try again.',
      'O Worker recusou este fluxo. Confira os campos e tente de novo.',
    )
  if (code === 'invalid-request')
    return t('The Worker could not understand the request.', 'O Worker não entendeu o pedido.')
  return message
}
