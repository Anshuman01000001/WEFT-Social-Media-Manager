# WEFT handoff · 27 December 2026

For Claude Code and Codex. See [AGENTS.md](AGENTS.md) for commands and boundaries. Work started at `8e68a5e` on `feat/packaging-and-icons`. Changes remain uncommitted, including the inherited focus files. Keep the original work when staging. No production, GitHub or Jira changes were made remotely.

## Jira review and implementation

Read the four In Progress issues through the local Codex Atlassian MCP connection. Each had zero comments. JQL found no attachments or explicit issue links. The descriptions contain the acceptance requirements. Also reviewed KAN-28/29, KAN-38/39, KAN-50/53/55/57. No tickets were changed.

- [KAN-27](https://n3wleaf.atlassian.net/browse/KAN-27) — Starts and overdue steps queue email, OS and in-app rows. Completion, timeout and early rewards queue in-app only. Electron acknowledges OS notifications after display and in-app items on receipt. The bell tracks unseen items locally and shows failed mail in red. The extra weekly report is deferred by KAN-29.
- [KAN-37](https://n3wleaf.atlassian.net/browse/KAN-37) — Retained the one-minute Worker cron and shared timestamp rules. D1 reads precede one guarded write batch for runs, steps, cadence and outbox. Completed steps are skipped. SMTP runs after commit because external delivery cannot be rolled back. Pending mail uses a two-minute claim lease and up to three attempts with one- and two-minute retry delays. Dedupe keys and stable Message-IDs reduce duplicates. A crash after Gmail accepts a message but before recording success can still cause a repeat.
- [KAN-58](https://n3wleaf.atlassian.net/browse/KAN-58) — Existing accents, number keys 1–9 and Escape retained. Ctrl+Shift+Space (Cmd on macOS) restores and focuses Live. Explicit X11 uses native grabs. Wayland uses the global shortcuts portal and may require user approval.
- [KAN-49](https://n3wleaf.atlassian.net/browse/KAN-49) — Gear opens settings. English/Portuguese, display zone, date order and 12/24-hour time persist per device. Some validation, system and error messages remain English. Native date inputs use system conventions. Recipient and reward threshold (default 30%) are saved in D1 for cloud mode, locally for samples. Test mail uses the outbox. Sample and accelerated demo modes do not send mail.

## Running and validation

- See [AGENTS.md](AGENTS.md) for commands. After building, run `pnpm --dir apps/desktop exec electron .` for samples. Workflow changes reset on restart.
- Apply migrations through `0003_delivery.sql` locally with `pnpm --dir apps/api run db:migrate:local`. Configure `API_KEY` in the ignored Worker `.dev.vars`. For development cloud mode set `WEFT_STATE_SOURCE=cloud`, `WEFT_API_URL=http://localhost:8787` and the matching `WEFT_API_KEY` in the Electron main process environment. Packaged mode requires HTTPS and always uses cloud. Without configuration it opens offline. No production migration or deployment was run.
- The authenticated endpoints cover state, step completion, settings, test email and notification acknowledgement. Polling runs every 15 seconds and on focus/resume. KAN-53 still needs workflow CRUD, first-run keychain setup and durable offline reads. History and reports remain pending.
- On Arch Linux with Node 26.13.0 and pnpm 11.25.0, frozen installation, checks, build and Worker dry run passed. Vitest passed 329 tests in 28 files. Shared coverage was 98.87% lines and 97.29% branches. A disposable Wrangler D1 database and Electron exercised polling, settings, completion and OS/in-app acknowledgements. X11 shortcut navigation passed. Wayland launch passed but portal activation is unconfirmed.
- SMTP transport was mocked. Verify the KAN-47 sender prerequisites and run a separately authorized Gmail delivery check with `SMTP_USER` and `SMTP_APP_PASSWORD` in Worker secrets before sign-off. No real email was sent.

## Packaging

Run `pnpm --dir apps/desktop run build:linux` after building. Launch `apps/desktop/release/WEFT-0.1.0.AppImage` on Arch. Use `--ozone-platform=x11` or `--ozone-platform=wayland` if necessary. AppImage passed on Wayland and the extracted `WEFT-0.1.0-amd64.deb` executable passed on X11 with a Mesa warning. Both passed local file loading, IPC, renderer isolation and navigation checks. DEB installation on Debian remains untested. Confirm the GitHub noreply maintainer address before distribution.

The desktop Actions workflow builds manually or on matching version tags. It uploads installers only. Native Windows NSIS and Intel/Apple Silicon macOS DMGs remain untested. Before public distribution configure Windows Authenticode signing and timestamping, Apple Developer ID signing, hardened runtime, notarization and stapling. Keep credentials in CI secrets. No public release job is configured.
