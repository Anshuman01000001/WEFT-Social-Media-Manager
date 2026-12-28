import { safeStorage, app } from 'electron'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { connectionSource, type SavedCredentials } from './connectionSource'
import { type Credentials } from './storage'

function secure() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  )
}
const file = () => join(app.getPath('userData'), 'worker.enc')

function readSaved(): SavedCredentials | null {
  try {
    if (!secure()) return null
    const saved = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as Credentials
    return { origin: saved.origin, key: saved.key }
  } catch {
    return null
  }
}

/**
 * The account the app uses, and whether the environment pinned it.
 *
 * A complete environment pair wins over the saved connection and pins it,
 * so a connection made in the app cannot replace it. See
 * `connectionSource.ts` for the rule.
 */
export function loadConnection(): { pair: Credentials | null; pinned: boolean } {
  return connectionSource(process.env, readSaved, app.isPackaged)
}
export function remember(pair: Credentials) {
  if (!secure()) return false
  const temp = file() + '.tmp'
  writeFileSync(temp, safeStorage.encryptString(JSON.stringify(pair)), { mode: 0o600 })
  renameSync(temp, file())
  return true
}
