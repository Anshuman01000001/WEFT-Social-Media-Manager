# Master prompt — resume WEFT work in a new chat

Paste everything below the line into a new Claude Code chat, started in
`/home/anshuman/Documents/larger-projects/puja-system/system-main`.

---

You are continuing the **WEFT** project: a desktop app for a clothing brand
where workflows repeat on a schedule, each workflow is a list of steps with
deadlines, and finishing a step early banks minutes.

## Read these first, in this order

1. `AGENTS.md` — the development guide: commands and the hard boundaries.
2. `HANDOFF.md` — what is done, what is verified, and what is still open.
3. `CONTRIBUTING.md` — branching, commit format, CI/CD conventions.

Read them before touching anything. `docs/architecture.md` and
`docs/local-development.md` are the original scaffold and **lag the
implementation** — they are not the spec.

## Where things are

| What                      | Where                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| This repository (the app) | `/home/anshuman/Documents/larger-projects/puja-system/system-main`                                    |
| Design notes (the vault)  | `/home/anshuman/Documents/larger-projects/puja-system/system-notes/WEFT---Social-Media-Manager/puja/` |
| Jira                      | `https://n3wleaf.atlassian.net/browse/KAN-nn`                                                         |

The vault is the reasoning behind the decisions. The code is the truth about
what exists.

## Current state

- `main` is at `267f391` (PR #11, the Gmail API mailer). **Two branches are
  pushed and CI-green but not merged** — `fix/second-instance-quit` (a startup
  crash, and the rewritten handoff) and `feat/i18n-pass` (the Portuguese pass,
  stacked on the first). `feat/gmail-api` is superseded. See "Waiting to be
  merged" in `HANDOFF.md`.
- Both open branches used to revert the Gmail trim fix (`a2e3ea9`, PR #11);
  they were cut from `646bf37` and now carry it. Nothing was force-pushed.
- `pnpm run verify` is green: **368 tests in 34 files** on `main`, **382 in 40**
  on `feat/i18n-pass`, **413 in 43** on `feat/history-budget`. Shared coverage
  99.09% lines and 96.17% branches.
- **The live Jira board was read on 29 December** — 66 issues, and twenty of
  them were behind the code. They are now synced. What is left on it:
  KAN-45, KAN-61, KAN-62 and the deferred social-media and reports work.
- The history budget and its retention settings are built (KAN-68, KAN-69) on
  `feat/history-budget`. D1 cannot report its file size from inside the
  Worker, so the budget measures the history's own bytes.
- The Worker refuses a write with a **code**, not with English: `RejectionCode`
  lives in `@weft/shared`, the app translates it in
  `apps/desktop/src/renderer/src/app/rejectionText.ts`. The English sentence is
  only a fallback for a code the app does not know.
- The Worker is a real Cloudflare Worker now: it owns the one-minute cron, the
  tick, the outbox and the notification pipeline, against D1 with migrations
  through `0003_delivery.sql`. It is **deployed to production**: the **Deploy
  Worker** workflow runs on every `main` push that touches the Worker, applies
  the remote migrations and health-checks the endpoint afterwards. The remote
  database is at `0003_delivery.sql`.
- **Mail works.** It goes through the Gmail API, not SMTP — a Worker cannot
  open a raw SMTP connection to Gmail. The first real message was sent on
  28 December.
- The Electron app is a real client: it polls `GET /state`, writes through the
  API, keeps a disposable `snapshot.sqlite` cache in `userData`, and has the
  tray, the global shortcut, the settings screen and the packaged installers.
  It names the Worker it is using, and an environment pair pins it.
- `packages/shared` holds the pure rules and the injected `Clock`.

## Commands that matter

```bash
pnpm install --frozen-lockfile   # and `pnpm run setup` for a fresh checkout
pnpm run verify                   # typecheck + lint + format + tests
pnpm run test:coverage            # the 80% gate on packages/shared
pnpm run build                    # Worker dry-run + the desktop bundles
pnpm exec vitest run focus scheduler   # targeted tests
pnpm --dir apps/api run dev:demo  # local Worker on the accelerated clock
pnpm --dir apps/api run db:migrate:local
pnpm --dir apps/desktop run build:linux
```

Run the Worker locally against disposable D1 for tests. For cloud-mode
development set `WEFT_STATE_SOURCE=cloud`, `WEFT_API_URL` and `WEFT_API_KEY`
in the Electron main-process environment. A complete environment pair
**pins** the app: the settings screen names the Worker in use, and a
connection made in the app cannot replace it.

## Boundaries — do not break these

- `packages/shared` owns pure rules and types only: inject a `Clock`, test with
  `ManualClock`, keep SQL, Electron and wall-clock reads out.
- `apps/api` owns D1 and the scheduled tick. Store UTC milliseconds. Add
  **forward** migrations after `0002` and preserve existing rows — never repeat
  the destructive table replacement `0002` did.
- `apps/desktop` is Electron main → isolated preload → React. Credentials and
  network calls stay in main; the preload exposes typed operations only.
  Development defaults to in-memory samples; a packaged app requires cloud mode.
- Strict TypeScript, small modules, immutable updates, colocated Vitest tests.
  **Write the failing test first.**
- **Do not deploy, push, publish, update Jira or change production without
  explicit approval.** Relevant `main`-branch changes can deploy on their own.

## Still open

Work through these in order; each is a real, named gap.

1. **KAN-68/69** — history retention and protected-workflow rules are
   outstanding, and there is no automated history deletion. The 52 failed
   outbox rows from the SMTP era are the proof.
2. **The installers have never been built by CI.** Every target is configured
   now — RPM, tar.gz and a Windows portable executable are new — but no
   workflow run has produced them, and there is **no public release job**: the
   installers exist only as Actions artifacts. Before public distribution:
   Windows Authenticode signing and timestamping, Apple Developer ID signing,
   hardened runtime, notarization and stapling.
3. **DEB installation on Debian is untested**, and the GitHub noreply maintainer
   address needs confirming before distribution.
4. **Wayland portal activation and a real keychain round trip are unverified.**
   Sample navigation and Portuguese settings passed on Wayland; the X11 shortcut
   passed earlier.
5. Native tray interactions, notification clicks and login behaviour still need
   platform checks.
6. Detailed cloud timeline queries need connectivity to work. The path is sound
   while the app is connected and is now covered by tests; what is missing is
   the run history in the local cache, so offline the timeline can only say to
   reconnect.
7. **The Gmail consent screen must be on "In production", not "Testing".**
   Google expires a refresh token after seven days otherwise, and email then
   stops working with no error.
8. **KAN-40** (reports) and **KAN-29** (weekly report) are deferred.
9. **The live Jira list has never been read.** `HANDOFF.md` says how to
   connect; the repo only names 28 of the tickets.

## Two traps that will bite you

- **The design notes have drifted from the code.** The vault says the early
  threshold is 15% and that a run closes only when _all_ steps are completed.
  The code uses **30%** and lets **the last step end the run**. The code is
  right; the notes are stale. Fix the notes, not the code.
- **Electron 45 does not download its binary during `pnpm install`.** It is an
  explicit `pnpm run setup` step. npm 12 and pnpm 11 also block dependency
  install scripts by default; `pnpm-workspace.yaml` already allows the three
  that are needed.

## Before you claim anything is done

`pnpm run verify` green, `pnpm run test:coverage` at or above the 80% gate,
`pnpm run build` clean, and the behaviour actually exercised — not just
typechecked. Say plainly what you verified and what you did not.
