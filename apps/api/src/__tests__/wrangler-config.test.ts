import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Demo mode must never reach the deployed worker. Every DEMO_ setting lives
 * under [env.demo], which only `wrangler dev --env demo` reads.
 */
const toml = readFileSync(
  fileURLToPath(new URL('../../wrangler.toml', import.meta.url).href),
  'utf8',
)

/** Each non-comment line, with the [table] it sits under. */
function linesWithTable(text: string): { table: string; line: string }[] {
  let table = ''
  const out: { table: string; line: string }[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim()
    if (line === '') continue
    const header = /^\[\[?([^\]]+)\]\]?$/.exec(line)
    if (header) table = (header[1] ?? '').trim()
    else out.push({ table, line })
  }
  return out
}

describe('wrangler.toml - demo mode stays out of production', () => {
  const entries = linesWithTable(toml)

  it('sets DEMO_ variables only under [env.demo]', () => {
    const demo = entries.filter(({ line }) => line.includes('DEMO_'))
    expect(demo.length).toBeGreaterThan(0)
    for (const { table } of demo) expect(table.startsWith('env.demo')).toBe(true)
  })

  it('gives the demo its own database, separate from the normal one', () => {
    const ids = entries
      .filter(({ line }) => line.startsWith('database_id'))
      .map(({ table, line }) => ({ table, id: line.split('=')[1]?.trim() }))
    const main = ids.find(({ table }) => table === 'd1_databases')
    const demo = ids.find(({ table }) => table === 'env.demo.d1_databases')
    expect(main).toBeDefined()
    expect(demo).toBeDefined()
    expect(demo?.id).not.toBe(main?.id)
  })

  it('does not give the demo a cron trigger of its own to deploy', () => {
    expect(entries.some(({ table }) => table === 'env.demo.triggers')).toBe(false)
  })
})
