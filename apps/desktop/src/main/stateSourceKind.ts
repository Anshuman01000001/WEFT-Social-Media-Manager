import type { StateSourceKind } from '@weft/shared'

/**
 * Where the app's data comes from, decided once at start-up.
 *
 *   WEFT_STATE_SOURCE=sample   sample runs, no network (development default)
 *   WEFT_STATE_SOURCE=cloud    the worker, through the main process (KAN-53)
 *
 * A packaged app is always `cloud`: sample data can never reach the client.
 */
export function stateSourceKind(
  env: Record<string, string | undefined>,
  packaged: boolean,
): StateSourceKind {
  if (packaged) return 'cloud'
  const value = (env['WEFT_STATE_SOURCE'] ?? 'sample').trim().toLowerCase()
  if (value === 'sample' || value === 'cloud') return value
  throw new Error(
    `WEFT_STATE_SOURCE must be "sample" or "cloud", got "${env['WEFT_STATE_SOURCE']}"`,
  )
}
