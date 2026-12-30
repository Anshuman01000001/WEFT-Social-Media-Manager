# WEFT handoff · 29 December 2026

For Claude Code and Codex. See [AGENTS.md](AGENTS.md) for commands and boundaries.

`main` is at `ae7f138` — PR #12 (the second-instance crash fix) and PR #13 (the Portuguese pass) are merged. **Two branches are still open** — see "Waiting to be merged" below. `feat/gmail-api` is superseded and can be deleted. Production is deployed, in daily use, and sends real email.

## The Jira board

**The live board was read on 29 December** — 66 issues, where the repo only ever named 28. The board is now the truth, and it was behind the code: twenty tickets the app has already shipped still read To Do or In Progress. Those were moved on 29 December, each with a comment naming what proved it. The board now stands at **39 Done, 14 In Review, 12 To Do, 1 In Progress**.

What is genuinely left on it: **KAN-68/69** (the history budget and its retention settings — built, awaiting review), **KAN-45** (Windows and macOS packaging), **KAN-61** (the platform checks), **KAN-62** (the updater, blocked on Gui), and the deferred social-media and reports work — KAN-6, 21–26 and 40.

Jira is at `https://n3wleaf.atlassian.net`. There is **no Jira MCP tool in the Claude Code session** and no `jira` CLI; Codex has an Atlassian MCP at `https://mcp.atlassian.com/v2/mcp`, but its OAuth token is not reachable from here. The working path is a netrc file the user creates themselves, because the auto-mode classifier refuses to let an agent write or inline the token — it refused again on 29 December, even after the user approved it in the session, so the file has to come from the user's own shell:

```bash
mkdir -p ~/.config/weft
cat > ~/.config/weft/jira-netrc <<'EOF'
machine n3wleaf.atlassian.net
  login anshuman.aggarwal6@gmail.com
  password <the api token>
EOF
chmod 600 ~/.config/weft/jira-netrc
```

With that file in place, `curl --netrc-file ~/.config/weft/jira-netrc` passes the classifier and the queries work. The token the user pasted on 28 December is in that transcript and should be rotated.

The whole board in one call:

```bash
curl -s --netrc-file ~/.config/weft/jira-netrc \
  'https://n3wleaf.atlassian.net/rest/api/3/search/jql?jql=project%3DKAN%20ORDER%20BY%20key&maxResults=100&fields=summary,status,issuetype'
```

## What changed on 28 and 29 December

**Email works.** The mailer now goes through the **Gmail API** instead of SMTP. A Worker cannot open a raw SMTP connection to Gmail — proved twice, see the traps below. The API needs `MAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN` on the Worker; `apps/api/README.md` has the steps. The first real message was sent on 28 December, and `POST /test-email` sends one through the outbox and reports whether it went.

**The app says which Worker it is using, and the environment pins it.** A complete environment pair (`WEFT_API_URL` and `WEFT_API_KEY`) wins over the connection saved in the keychain and **pins** the app: a connection made in the app can no longer replace it. The settings screen names the Worker in use.

**The Portuguese pass is complete.** Every string in the renderer and in the main process is translated — the tray menu and the desktop notifications included, which live in the main process and are now told which language to speak. The only English left is the Worker's own validation messages, which arrive from the API as they are.

**A startup crash, found by running the app.** A second instance takes the single-instance lock path and quits before the app is ready; Electron refuses `globalShortcut.unregisterAll()` until it is, so it threw and the second instance died instead of closing. Fixed, and verified by launching the app twice.

**The app was run again on 29 December, on Wayland.** A second launch now prints nothing at all and exits with code 0 — it quits quietly, which is the fix working. The app itself starts, the Live workflows screen draws the sample workflows, the settings screen opens, and switching the language to Portuguese translates the whole renderer ("Configurações gerais", "Aparência", "Idioma", "Fuso horário"). The global shortcut call did not report a failure, so the Wayland path gets as far as registering — whether the portal grants it is still unverified.

**The history budget and its retention settings are built (KAN-68, KAN-69), on `feat/history-budget`.** The history may not grow past 100 MB. The worker measures it hourly, warns once at 80% and once at 90% through the notification centre, and at 100% runs a cleanup pass that frees 10 MB — the three groups in the order the settings name, the oldest first inside a group, protected workflows never touched. When nothing can be freed the worker stops opening new runs and says so, once a day. Settings has a History section: the budget read-only, the order reorderable, "a long time" between 30 and 180 days, and the protected workflows. One deliberate difference from the ticket: **D1 cannot report its file size from inside the Worker** (`PRAGMA page_count` is not supported), so the budget measures the history's own bytes — which is exactly what a cleanup frees.

**The Worker's refusals now arrive as a code, not as English.** The Worker does not know the user's language, so it answers a refused write with a `RejectionCode` (`workflow-conflict`, `step-unavailable`, `invalid-draft`, `invalid-request`) and keeps the English sentence only as a fallback. The app translates the code, the same way the offline reason already works. `packages/shared/src/live.ts` holds the type; `apps/desktop/src/renderer/src/app/rejectionText.ts` holds the words. Every screen that showed the Worker's sentence raw now goes through it.

## Three traps

1. **Raw SMTP from a Worker is a dead end.** On port 465 the egress proxy refuses the connection outright (`proxy request failed, cannot connect to the specified address`). On port 587 the TCP connect and the STARTTLS handshake both succeed and the socket then dies before the server sends a byte (`Connection closed unexpectedly`). Neither is a credential problem — no password was ever offered to Gmail. Use the Gmail API.
2. **Read the error in the outbox row; it now tells the truth.** `flushEmail` used to store the literal `'Email delivery failed'`. It now stores the real message, capped at 200 characters. That change is what ended the SMTP debugging — the row said `invalid_client: The OAuth client was not found`, which named the problem in one line. `apps/api/src/delivery.ts` holds `errorMessage()`.
3. **A second instance of the app crashes** unless the `will-quit` handler checks `app.isReady()` first. Same guard the `second-instance` handler already had.

## Still open

1. **The installers have never been built by CI.** Every target is configured now — RPM, tar.gz and the Windows portable executable are new — but no workflow run has produced them, and Windows NSIS and the macOS DMGs have still never been built. On `feat/packaging` a version tag also collects every installer into a **draft** GitHub Release, so they are in one place; it stays a draft until it is published by hand. Before public distribution: Windows Authenticode signing and timestamping, Apple Developer ID signing, hardened runtime, notarization and stapling.
2. **DEB installation on Debian is untested**, and the GitHub noreply maintainer address needs confirming before distribution.
3. **Wayland portal activation and a real keychain round trip are still unverified.** The app now runs and the whole renderer translates on Wayland, and the shortcut call does not fail — but whether the portal grants the shortcut, and whether the keychain round trip works, are still not exercised.
4. **Native tray interactions, notification clicks and login behaviour** still need platform checks.
5. **Detailed cloud timeline queries need connectivity to work.** The whole path is sound while the app is connected: the renderer asks for the right workflow and the main process builds the right URL, and both are now covered by tests. What is missing is the run history in the local cache — `snapshot.sqlite` holds the `/state` snapshot only, so offline the timeline can say nothing but "reconnect".
6. **The Gmail consent screen must be on "In production", not "Testing".** Google expires a refresh token after seven days otherwise, and email stops working with no error. Worth checking before it bites.
7. **52 failed rows** sit in the production outbox, showing as red mail in the bell. They are terminal, so the cron will not retry them. Clearing them is one `DELETE`; it has not been done because it is a production write and it removes the record of the SMTP era. KAN-68 should solve it properly. **The user chose on 29 December to leave them for KAN-68.**
8. **The email noise, and the step estimates behind it.** The production notification recipient was cleared on 29 December, so no email is sent until an address is put back in Settings. The reason it was noisy: the one production workflow repeats every 120 minutes with steps estimated at 2, 4 and 10 minutes, so every step of every run goes overdue, and each overdue step sends its own email — four per cycle. The mailer is behaving as designed (KAN-29 sends an email when a step runs out of time). Two ways to make it quieter, both needing the owner's call: raise the step estimates to something realistic, so only the run-started email is sent; or change the Worker to email once per run instead of once per overdue step.
9. **KAN-40** (reports) and **KAN-29** (weekly report) are deferred.

## Running and validation

- See [AGENTS.md](AGENTS.md) for commands. After building, run `pnpm --dir apps/desktop exec electron .` for samples. Workflow changes reset on restart.
- Apply migrations through `0003_delivery.sql` locally with `pnpm --dir apps/api run db:migrate:local`. Configure `API_KEY` in the ignored Worker `.dev.vars`. For development cloud mode set `WEFT_STATE_SOURCE=cloud`, `WEFT_API_URL=http://localhost:8787` and the matching `WEFT_API_KEY` in the Electron main process environment. Packaged mode requires HTTPS and always uses cloud. Without configuration it opens Connect to WEFT.
- `pnpm run dev:demo` runs the Worker on a 60× clock with its own database under `.wrangler/demo-state`, wiping it on every start, and fires the tick every 5 real seconds because `wrangler dev` never fires Cloudflare's cron on its own.
- State refreshes every 15 seconds and on focus/resume. The disposable `snapshot.sqlite` in Electron userData holds unencrypted workflow data scoped to the connection, without the API key. Offline writes are blocked and never queued.
- `pnpm run verify` is green: **368 tests in 34 files** on `main`, **382 in 40** on `feat/i18n-pass`, and **413 in 43** on `feat/history-budget`. Shared coverage 99.09% lines and 96.17% branches against the 80% gate.
- Production: the Worker is deployed, the remote database is at `0003_delivery.sql`, and `DEPLOY_WORKER` is set so the Deploy Worker workflow deploys `main` on every push that touches it. **The notification recipient in the production `settings` row is empty** (cleared on 29 December): an empty recipient means the Worker sends no mail, and the app's Settings screen takes an address back.
- Electron warns that synchronous safeStorage availability checks are deprecated.

## Packaging

Run `pnpm --dir apps/desktop run package` after building. It writes the installers into `apps/desktop/release/`.

**Linux** builds an AppImage, a DEB, an RPM and a tar.gz. **Windows** builds an NSIS installer and a portable executable that runs with no install. **macOS** keeps its Intel and Apple Silicon DMGs and ZIPs. The AppImage is the one to try first on an unfamiliar distro: it runs without installing anything. These targets are on `feat/packaging`, which is based on `main` and merges independently of the other branches.

On 29 December the AppImage was built on Arch and launched: it mounted through FUSE and opened the "Connect to WEFT" screen, which is what a packaged app must do. The DEB's control file was read and is right — the standard Electron dependencies, the GitHub noreply maintainer address, a description. The RPM could not be built on that machine (`rpmbuild` is absent) and is built on the CI runner instead, which installs it.

The desktop Actions workflow builds all three platforms on their own runners and uploads every installer as an artifact. A version tag (`v0.1.0`) triggers a build and collects the installers into a draft release. Windows signing is wired to the `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets, so the build stays unsigned until a certificate is added. Before public distribution configure Windows Authenticode signing and timestamping, and Apple Developer ID signing, hardened runtime, notarization and stapling.

**v0.1.2 is released.** The release notes live in `docs/releases/v0.1.2.md`, so the next one has a template to copy. On 29 December the AppImage, DEB, RPM and tar.gz for Linux, and the NSIS installer and the portable executable for Windows, went out on the releases page. The builds are unsigned, so Windows SmartScreen will warn on the first run.

**macOS is not in this release.** The macOS runner pool did not give this repository a runner within the fifteen minutes a queued job waits, twice. The mac targets are still configured in `electron-builder.yml`, so a build on a Mac still produces the DMGs and ZIPs — the release workflow simply does not ask for a macOS runner yet.

Three tags exist: `v0.1.0` and `v0.1.1` are dead (their runs built Linux and Windows and then failed before the release was made) and can be deleted; `v0.1.2` is the one that shipped.

## Waiting to be merged

Two branches, both CI-green, both still needing PRs. `fix/second-instance-quit` and `feat/i18n-pass` are merged and are gone from this list:

| Branch                | What it holds                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `feat/history-budget` | the history budget and its retention settings (KAN-68, KAN-69)                                                                  |
| `feat/packaging`      | RPM, tar.gz and the Windows portable executable, and the workflow that builds them. Based on `main`, so it merges independently |

`feat/history-budget` is stacked on `feat/i18n-pass`. **Merging it to `main` applies migration `0004` to the production database and deploys the Worker**, because the Deploy Worker workflow runs on main pushes. `0004` is additive: two new tables and one new column, and it changes no existing row.

`feat/i18n-pass` is stacked on `fix/second-instance-quit`: open its PR against that branch, and merge the fix first — after that the diff against `main` is the Portuguese pass alone.

`feat/gmail-api` is **superseded**: its two commits are documentation, and everything they say is in the rewritten handoff above. It can be deleted.

**Two branches used to revert the Gmail trim fix, and neither does now.** `feat/i18n-pass` and `fix/second-instance-quit` were both cut from `646bf37`, before `a2e3ea9` (PR #11), so merging either one as it stood would have undone `apps/api/src/gmail.ts`. Both carry `a2e3ea9` now, and both are merged. Nothing was force-pushed: the pushes were fast-forwards, and the trees are identical to a rebase of the same commits.
