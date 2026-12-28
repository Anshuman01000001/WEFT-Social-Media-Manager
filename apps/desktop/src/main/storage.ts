import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Snapshot } from '@weft/shared'

export interface Credentials {
  origin: string
  key: string
}
interface Cached {
  lastSyncAt: number
  state: Snapshot
}

export function credentials(base: string, key: string, packaged: boolean): Credentials | null {
  const url = URL.parse(base)
  if (
    !url ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !key.trim()
  )
    return null
  const local =
    !packaged &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  return local || url.protocol === 'https:' ? { origin: url.origin, key: key.trim() } : null
}

// A single disposable snapshot. Do not replay another account's cached state.
function cache(dir: string, pair: Credentials, value?: Cached): Cached | null {
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(join(dir, 'snapshot.sqlite'))
    db.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY, owner TEXT, data TEXT)')
    const owner = createHash('sha256').update(JSON.stringify(pair)).digest('hex')
    if (value) {
      db.prepare('INSERT OR REPLACE INTO snapshot VALUES (1,?,?)').run(owner, JSON.stringify(value))
      return value
    }
    const row = db.prepare('SELECT data FROM snapshot WHERE owner=?').get(owner)
    if (typeof row?.data !== 'string') return null
    const result = JSON.parse(row.data) as Cached
    return Array.isArray(result?.state?.workflows) ? result : null
  } catch {
    return null
  } finally {
    db?.close()
  }
}
export function readCache(dir: string, pair: Credentials) {
  return cache(dir, pair)
}
export function writeCache(dir: string, pair: Credentials, value: Cached) {
  cache(dir, pair, value)
}
