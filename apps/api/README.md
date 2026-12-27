# Worker API

The Cloudflare Worker that owns the WEFT schedule, the database and the email
sender.

Wrangler is a local dev dependency. The D1 binding is configured in
`wrangler.toml` and the numbered SQL files live under `migrations/`.
`GET /health` is the endpoint the deploy workflow health-checks.

Cloudflare Cron Triggers own scheduling - the tick fires every minute.

## Local

```bash
pnpm exec wrangler d1 migrations apply DB --local
pnpm dev
```

Secrets come from `.dev.vars` (copy `.dev.vars.example`). They are
gitignored; the deployed worker gets them with `wrangler secret put`.

## Demo mode (development only)

The whole worker on your machine, on a clock running 60 times faster than real
time (1 real minute = 1 hour), so a run can start, go overdue and time out
inside a meeting. Nothing reaches Cloudflare.

```bash
pnpm dev:demo                     # tick every 5 real seconds (5 demo minutes)
pnpm dev:demo --tick-seconds 60   # tick every real minute, like Cloudflare
pnpm dev:demo --port 8788         # another port
```

Every start is a clean slate: it wipes the local demo database
(`.wrangler/demo-state`, and nothing else), applies the migrations, starts
`wrangler dev --env demo` with demo time starting now, and fires the scheduled
tick on a timer. `wrangler dev` never fires Cloudflare's cron by itself, which
is why it warns "Scheduled Workers are not automatically triggered".

`GET /clock` returns `{ scale, origin, now }`. The app builds the same clock
with `clockFromConfig` from `@weft/shared`, so its countdowns match the
worker's. `pnpm dev` (no demo) returns `{ scale: 1, origin: 0, now }`.

The speed is `DEMO_TIME_SCALE` under `[env.demo]` in `wrangler.toml`. A test
fails if any `DEMO_` setting appears outside `[env.demo]`, so the deployed
worker always runs on real time.

## Deploy

The `deploy-worker.yml` workflow does this on `main`: apply the migrations to
the remote database, deploy, then check the health endpoint. See the CI/CD
section of the root README for the secrets and variables it needs.
