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

## Deploy

The `deploy-worker.yml` workflow does this on `main`: apply the migrations to
the remote database, deploy, then check the health endpoint. See the CI/CD
section of the root README for the secrets and variables it needs.
