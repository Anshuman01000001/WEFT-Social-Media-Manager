# Architecture

The short version. The longer version, with the reasoning behind each choice,
is kept separately as design notes:
[weft-design-notes](https://github.com/Anshuman01000001/WEFT---Social-Media-Manager/tree/main/puja/02%20Architecture).

## The three pieces

```
                     ┌────────────── Cloudflare ──────────────┐
                     │  Worker: API + 1-minute cron + engine   │
 Electron app ──────►│  D1: workflows, steps, runs, step_runs,  │
 (client)            │      notification_log, settings        │
      ▲              └───────────────────┬──────────────────────┘
      │                                  │ every minute
      │                                  ▼
 Gmail SMTP  ◄────────────────────  the worker sends
```

### `packages/engine` - the rules

Pure TypeScript. No Electron, no SQL, no `Date.now()`. It takes an injected
`Clock` and answers questions like "is this step overdue?", "when is this
step due?", "was this finished early?". Both other pieces import it, so the
UI and the scheduler cannot disagree about what is due.

### `apps/worker` - the scheduler

A Cloudflare Worker with a D1 database and a Cron Trigger that fires every
minute. It owns the schedule: it opens runs, writes deadlines, marks steps
overdue, and sends the emails. It is the only writer.

### `apps/desktop` - the client

Electron + React + Vite. It polls `GET /state`, renders what it gets, and
sends commands back. It fires the OS notifications the worker marks as
pending. It keeps a disposable local cache so the window opens instantly.

## The seams worth knowing about

| Seam            | Where                          | Why it exists                                        |
| --------------- | ------------------------------ | ---------------------------------------------------- |
| `Clock`         | `packages/engine/src/clock.ts` | Lets tests and demo mode control time                |
| `Env`           | `apps/worker/src/env.ts`       | Every binding and secret the worker has, in one type |
| `contextBridge` | `apps/desktop/src/preload`     | The only way the renderer reaches the main process   |

## Data

D1 is the source of truth. The schema is in
`apps/worker/migrations/0001_init.sql`.

## Not built yet

- The rules themselves - cadence, activation, completion gating, the
  early-reward maths
- The worker's HTTP API beyond `/health`
- The screens beyond a placeholder
- The tray, launch-at-login, global hotkeys and notifications

This repository is the scaffolding for those, not the thing itself.
