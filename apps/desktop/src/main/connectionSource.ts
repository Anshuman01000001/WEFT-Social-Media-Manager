import { credentials, type Credentials } from './storage'

/** A connection as it was saved, before the rules have been applied to it. */
export interface SavedCredentials {
  origin: string
  key: string
}

/**
 * Which account the app uses, and whether the environment pinned it.
 *
 * A complete environment pair (`WEFT_API_URL` and `WEFT_API_KEY`) wins over
 * the connection saved in the keychain, and it pins the app: a connection
 * made in the app cannot replace it, because that would silently ignore the
 * address the app was launched with.
 *
 * `readSaved` is a function so the keychain is only touched when the
 * environment says nothing. A complete environment pair must not wake the
 * keychain, or every start would ask for it.
 */
export function connectionSource(
  env: Record<string, string | undefined>,
  readSaved: () => SavedCredentials | null,
  packaged: boolean,
): { pair: Credentials | null; pinned: boolean } {
  const base = env['WEFT_API_URL']
  const key = env['WEFT_API_KEY']
  if (base && key) {
    const pair = credentials(base, key, packaged)
    // An environment pair that cannot be used is a mistake, not a pin. It
    // must not strand the app on a connect screen it is not allowed to fill
    // in, so it is treated as if the environment had said nothing.
    if (pair) return { pair, pinned: true }
  }
  const saved = readSaved()
  if (!saved) return { pair: null, pinned: false }
  return { pair: credentials(saved.origin, saved.key, packaged), pinned: false }
}
