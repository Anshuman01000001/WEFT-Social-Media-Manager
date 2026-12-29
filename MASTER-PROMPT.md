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

- PR #4 merged on 28 December. `main` is at `f273d78` and carries the whole of
  `feat/packaging-and-icons`; that branch is merged and can be deleted.
- Working tree clean. 338 tests in 29 files, all passing.
- The Worker is a real Cloudflare Worker now: it owns the one-minute cron, the
  tick, the outbox and the notification pipeline, against D1 with migrations
  through `0003_delivery.sql`. It is **deployed to production**: the **Deploy
  Worker** workflow runs on every `main` push that touches the Worker, applies
  the remote migrations and health-checks the endpoint afterwards. It deployed
  the merge of PR #4 on 28 December, and the remote database is at
  `0003_delivery.sql`.
- The Electron app is a real client: it polls `GET /state`, writes through the
  API, keeps a disposable `snapshot.sqlite` cache in `userData`, and has the
  tray, the global shortcut, the settings screen and the packaged installers.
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

1. **Production is deployed but unproven.** The Worker went live on 27
   December and the **Deploy Worker** workflow has deployed `main` on every
   push since, including the merge of PR #4. `DEPLOY_WORKER` is set, the
   remote database is at `0003_delivery.sql`, and the workflow health-checks
   the endpoint after each deploy. What is missing is real use of it: nothing
   has pointed the app at production yet, and no email has left it.
2. **No real email has ever been sent.** The mailer now goes through the
   **Gmail API**, not SMTP: a Worker cannot open a raw SMTP connection to
   Gmail, because the runtime drops the socket as soon as TLS is involved.
   The API needs `MAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and
   `GMAIL_REFRESH_TOKEN` on the Worker — `apps/api/README.md` has the steps.
   Until they are set, `POST /test-email` answers 503.
3. **Wayland portal activation and a real keychain round trip are unverified.**
   Sample navigation and Portuguese settings passed on Wayland; the X11 shortcut
   passed earlier.
4. **Windows NSIS and Intel/Apple Silicon macOS DMGs have never been built.**
   The workflow uploads installers as Actions artifacts; there is **no public
   release job**. Before public distribution: Windows Authenticode signing and
   timestamping, Apple Developer ID signing, hardened runtime, notarization and
   stapling.
5. **DEB installation on Debian is untested**, and the GitHub noreply maintainer
   address needs confirming before distribution.
6. **KAN-68/69** — history retention and protected-workflow rules are
   outstanding, and there is no automated history deletion.
7. **KAN-40** (reports) is deferred.
8. Native tray interactions, notification clicks and login behaviour still need
   platform checks.
9. **The Portuguese pass is nearly done.** Every string in the renderer is
   translated, and the app now says why it is offline in the user's language.
   Still English: the tray menu and the desktop notification body, which live
   in the main process and would need the language pushed to them, and the
   Worker's own validation messages, which come back from the API in English.
10. Detailed cloud timeline queries need connectivity to work.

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
