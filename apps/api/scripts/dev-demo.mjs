#!/usr/bin/env node
/**
 * Demo mode: the whole worker on your machine, on a sped-up clock.
 *
 *   pnpm dev:demo                      tick every 5 real seconds (5 demo minutes)
 *   pnpm dev:demo --tick-seconds 60    tick every real minute, like Cloudflare
 *   pnpm dev:demo --port 8788          serve on another port
 *
 * Every start is a clean slate:
 *   1. wipes the local demo database (only .wrangler/demo-state, nothing else)
 *   2. applies the migrations to it
 *   3. starts `wrangler dev --env demo` with demo time starting now
 *   4. fires the scheduled tick on a timer, because `wrangler dev` never fires
 *      Cloudflare's cron on its own
 *
 * Ctrl+C stops everything. Nothing here talks to Cloudflare.
 */
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const demoState = join(apiDir, '.wrangler', 'demo-state')
const wranglerBin = join(
  dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js',
)

/** The `wrangler dev` child process, once started. */
let worker

const { values } = parseArgs({
  options: {
    'tick-seconds': { type: 'string', default: '5' },
    port: { type: 'string', default: '8787' },
  },
})
const tickSeconds = Number(values['tick-seconds'])
const port = Number(values.port)
if (!Number.isFinite(tickSeconds) || tickSeconds <= 0) {
  fail(`--tick-seconds must be a positive number, got "${values['tick-seconds']}"`)
}
if (!Number.isInteger(port) || port <= 0) fail(`--port must be a port number, got "${values.port}"`)

const base = `http://localhost:${port}`
/** No wrangler advert banner, and no usage telemetry sent to Cloudflare from the demo. */
const quietEnv = { ...process.env, WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false' }

// 1. Wipe the demo database, and only it.
if (!demoState.endsWith(join('apps', 'api', '.wrangler', 'demo-state'))) {
  fail(`refusing to delete unexpected path ${demoState}`)
}
rmSync(demoState, { recursive: true, force: true })
log(`wiped the demo database (${demoState})`)

// 2. Fresh tables. stdin is closed so wrangler applies without asking.
const migrate = spawnSync(
  process.execPath,
  [
    wranglerBin,
    'd1',
    'migrations',
    'apply',
    'DB',
    '--local',
    '--env',
    'demo',
    '--persist-to',
    demoState,
  ],
  { cwd: apiDir, env: quietEnv, stdio: ['ignore', 'inherit', 'inherit'] },
)
if (migrate.status !== 0) fail('applying the migrations to the demo database failed (see above)')

// 3. The worker, with demo time starting now.
const origin = Date.now()
log(`demo time starts at ${new Date(origin).toISOString()} and runs at the scale in [env.demo]`)
worker = spawn(
  process.execPath,
  [
    wranglerBin,
    'dev',
    '--env',
    'demo',
    '--port',
    String(port),
    '--persist-to',
    demoState,
    '--var',
    `DEMO_ORIGIN:${origin}`,
  ],
  { cwd: apiDir, env: quietEnv, stdio: 'inherit' },
)

let timer
let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  clearInterval(timer)
  if (worker.exitCode === null) worker.kill('SIGINT')
  process.exitCode = code
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
worker.on('exit', (code) => {
  clearInterval(timer)
  if (!stopping) {
    log(`the worker stopped (exit ${code})`)
    process.exit(code ?? 1)
  }
})

// 4. The local stand-in for Cloudflare's cron.
await waitForWorker()
log(`ticking every ${tickSeconds} real second(s); Ctrl+C to stop`)
let ticks = 0
timer = setInterval(tick, tickSeconds * 1000)
await tick()

async function tick() {
  try {
    const fired = await fetch(`${base}/cdn-cgi/local/scheduled?cron=*+*+*+*+*`)
    const clock = await (await fetch(`${base}/clock`)).json()
    ticks += 1
    log(`tick ${ticks} (${fired.status}) - demo time ${new Date(clock.now).toISOString()}`)
  } catch (error) {
    if (!stopping) console.warn(`[demo] tick failed: ${error.message}`)
  }
}

async function waitForWorker() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (stopping) return
    try {
      if ((await fetch(`${base}/health`)).ok) return
    } catch {
      // not up yet
    }
    await new Promise((done) => setTimeout(done, 500))
  }
  fail(`the worker did not answer on ${base}/health within a minute`)
}

function log(message) {
  console.log(`[demo] ${message}`)
}

function fail(message) {
  console.error(`[demo] ${message}`)
  if (worker && worker.exitCode === null) worker.kill('SIGINT')
  process.exit(1)
}
