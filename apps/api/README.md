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

## Sending mail

The Worker sends through the **Gmail API**, not through SMTP. A Worker cannot
open a raw SMTP connection to Gmail: the runtime drops the socket as soon as
TLS is involved, before the server sends anything back. The Gmail API is
plain HTTPS, so it works from a Worker the way any other request does.

Four secrets are needed:

| Secret                | What it is                                                    |
| --------------------- | ------------------------------------------------------------- |
| `MAIL_FROM`           | the Gmail address the messages are sent from                  |
| `GMAIL_CLIENT_ID`     | the OAuth client id of the Google Cloud project               |
| `GMAIL_CLIENT_SECRET` | the OAuth client secret                                       |
| `GMAIL_REFRESH_TOKEN` | the long-lived token that lets the Worker act as that account |

### Getting them

1. In the [Google Cloud console](https://console.cloud.google.com/), create a
   project and enable the **Gmail API** for it.
2. Under _APIs & Services → Credentials_, create an **OAuth client ID** of
   type _Desktop app_. Note the client id and the client secret.
3. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground),
   open the gear menu, and paste in the client id and secret.
4. In _Step 1_, enter the scope `https://mail.google.com/` and click
   _Authorize API_. Sign in as the account that should send the mail.
5. In _Step 2_, click _Exchange authorization code for tokens_. The
   **refresh token** is what the Worker needs - copy it.

Then give them to the Worker:

```bash
cd apps/api
pnpm exec wrangler secret put MAIL_FROM
pnpm exec wrangler secret put GMAIL_CLIENT_ID
pnpm exec wrangler secret put GMAIL_CLIENT_SECRET
pnpm exec wrangler secret put GMAIL_REFRESH_TOKEN
```

The access token is short-lived, so the Worker exchanges the refresh token
for a new one as needed and keeps it until it is nearly expired.

The recipient address is not a secret: it is set from the app's Settings
screen and lives in the `settings` table in D1.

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
