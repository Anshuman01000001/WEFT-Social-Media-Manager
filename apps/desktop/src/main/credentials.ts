import { safeStorage, app } from 'electron'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { credentials, type Credentials } from './storage'

function secure() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  )
}
const file = () => join(app.getPath('userData'), 'worker.enc')
export function loadCredentials() {
  const base = process.env['WEFT_API_URL']
  const key = process.env['WEFT_API_KEY']
  if (base && key) return credentials(base, key, app.isPackaged)
  try {
    if (!secure()) return null
    const saved = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as Credentials
    return credentials(saved.origin, saved.key, app.isPackaged)
  } catch {
    return null
  }
}
export function remember(pair: Credentials) {
  if (!secure()) return false
  const temp = file() + '.tmp'
  writeFileSync(temp, safeStorage.encryptString(JSON.stringify(pair)), { mode: 0o600 })
  renameSync(temp, file())
  return true
}
