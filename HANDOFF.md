# WEFT handoff · 28 December 2026

For Claude Code and Codex. See [AGENTS.md](AGENTS.md) for commands and boundaries. PR #4 merged on 28 December, so `main` is at `f273d78` and carries the whole of `feat/packaging-and-icons`. Production is deployed.

## Jira review and implementation

Read the four In Progress issues through the local Codex Atlassian MCP connection. Each had zero comments. JQL found no attachments or explicit issue links. The descriptions contain the acceptance requirements. Also reviewed KAN-28/29, KAN-38/39, KAN-50/53/55/57.

- [KAN-27](https://n3wleaf.atlassian.net/browse/KAN-27) — Starts and overdue steps queue email, OS and in-app rows. Completion, timeout and early rewards queue in-app only. Electron acknowledges OS notifications after display and in-app items on receipt. The bell tracks unseen items locally and shows failed mail in red. The extra weekly report is deferred by KAN-29.
- [KAN-37](https://n3wleaf.atlassian.net/browse/KAN-37) — Retained the one-minute Worker cron and shared timestamp rules. D1 reads precede one guarded write batch for runs, steps, cadence and outbox. Completed steps are skipped. Mail goes out after commit because external delivery cannot be rolled back. Pending mail uses a two-minute claim lease and up to three attempts with one- and two-minute retry delays. Dedupe keys and stable Message-IDs reduce duplicates. A crash after Gmail accepts a message but before recording success can still cause a repeat.
- [KAN-58](https://n3wleaf.atlassian.net/browse/KAN-58) — Existing accents, number keys 1–9 and Escape retained. Ctrl+Shift+Space (Cmd on macOS) restores and focuses Live. Explicit X11 uses native grabs. Wayland uses the global shortcuts portal and may require user approval.
- [KAN-49](https://n3wleaf.atlassian.net/browse/KAN-49) — Gear opens settings. English/Portuguese, display zone, date order and 12/24-hour time persist per device. Some validation, system and error messages remain English. Native date inputs use system conventions. Recipient and reward threshold (default 30%) are saved in D1 for cloud mode, locally for samples. Test mail uses the outbox. Sample and accelerated demo modes do not send mail.

## Local implementation since c048fb3

- KAN-53 and KAN-20 — Cloud workflow creation, edits, reordering and soft deletion use authenticated D1 batches. Active runs retain their step snapshots. Settings include appearance and connection setup. Electron main encrypts credentials in `worker.enc` using safeStorage and refuses Linux plaintext fallback. A complete environment pair overrides the saved connection **and pins the app**: a connection made in the app cannot replace it, and the settings screen names the Worker in use.
- KAN-67 — Workflow change history includes archived workflows. Restore a workflow or a removed step from History. The full change log currently travels with each state refresh.
- KAN-43 and KAN-44 — Usage dashboard, workflow timeline, status filters, run statistics and paginated history. Detailed cloud timeline queries need connectivity. KAN-40 reports are deferred. KAN-68/69 retention and protection rules remain outstanding. No automated history deletion.
- KAN-61 — Single instance, tray count and notification pause, notification click-through to a run and packaged Windows/macOS login preference. Native tray interactions, notification clicks and login behavior still need platform checks.

## Running and validation

- See [AGENTS.md](AGENTS.md) for commands. After building, run `pnpm --dir apps/desktop exec electron .` for samples. Workflow changes reset on restart.
- Apply migrations through `0003_delivery.sql` locally with `pnpm --dir apps/api run db:migrate:local`. Configure `API_KEY` in the ignored Worker `.dev.vars`. For development cloud mode set `WEFT_STATE_SOURCE=cloud`, `WEFT_API_URL=http://localhost:8787` and the matching `WEFT_API_KEY` in the Electron main process environment. Packaged mode requires HTTPS and always uses cloud. Without configuration it opens Connect to WEFT. Use the updated Worker for the new routes. Production runs the same code: the Deploy Worker workflow deployed `main` on the merge of PR #4, and the remote database is at `0003_delivery.sql`.
- State refreshes every 15 seconds and on focus/resume. The disposable `snapshot.sqlite` in Electron userData holds unencrypted workflow data scoped to the connection, without the API key. Offline writes are blocked and never queued.
- Arch Linux passed `pnpm run verify`, coverage and build including Worker dry run. Vitest passed 338 tests in 29 files. Shared coverage reached 98.87% lines and 97.29% branches. Electron exercised create, edit, archive, restore and run history against disposable local D1, then reopened cached data after Worker shutdown. Sample navigation and Portuguese settings passed on Wayland. X11 shortcut passed previously. Wayland portal activation and a real keychain round trip remain unverified. Electron warns that synchronous safeStorage availability checks are deprecated.
- Mail goes through the **Gmail API**, not SMTP. A Worker cannot open a raw SMTP connection to Gmail: the runtime drops the socket as soon as TLS is involved, before the server sends anything back. On 28 December the SMTP transport was replaced with the API, which is plain HTTPS. It needs `MAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN` — `apps/api/README.md` has the steps. `POST /test-email` sends one message through the outbox and reports whether it went. No real email was sent before 28 December.

## Packaging

Run `pnpm --dir apps/desktop run build:linux` after building. Launch `apps/desktop/release/WEFT-0.1.0.AppImage` on Arch. Use `--ozone-platform=x11` or `--ozone-platform=wayland` if necessary. AppImage passed on Wayland and the extracted `WEFT-0.1.0-amd64.deb` executable passed on X11 with a Mesa warning. Both passed local file loading, IPC, renderer isolation and first-run connection screen checks. DEB installation on Debian remains untested. Confirm the GitHub noreply maintainer address before distribution.

The desktop Actions workflow builds manually or on matching version tags. It uploads installers only. Native Windows NSIS and Intel/Apple Silicon macOS DMGs remain untested. Before public distribution configure Windows Authenticode signing and timestamping, Apple Developer ID signing, hardened runtime, notarization and stapling. Keep credentials in CI secrets. No public release job is configured.
