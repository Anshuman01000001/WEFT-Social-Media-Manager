# WEFT

A workflow-loop desktop app for a clothing brand: workflows repeat on a
schedule, each workflow is made of steps with deadlines, and finishing a step
early earns banked minutes.

**Development status** — Live workflows, editing, history and recovery work with
samples and the updated Worker. Packaged builds prompt for an HTTPS Worker URL
and API key. Cached cloud data is read-only while offline.
See [HANDOFF.md](HANDOFF.md) for validation and limitations
and [AGENTS.md](AGENTS.md) for development commands.

## Installing

Prebuilt installers are on the
[releases page](https://github.com/Anshuman01000001/WEFT-Social-Media-Manager/releases).

| Platform | What to download                                                                     |
| -------- | ------------------------------------------------------------------------------------ |
| Linux    | the AppImage (runs on nearly any distro without installing), or a DEB, RPM or tar.gz |
| Windows  | the installer, or the portable executable that needs no install                      |
| macOS    | the DMG for Apple Silicon or Intel                                                   |

The builds are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn
on the first run.

## Architecture in one paragraph

The schedule, the database and the email sender live in a **Cloudflare
Worker** (D1 plus a 1-minute Cron Trigger). The **Electron app** is a client:
it pulls state over HTTPS and pushes every write back. The rules live in **one
shared pure TypeScript package** used by both halves, so the UI and the
scheduler cannot disagree.

The reasoning behind each choice is kept separately as design notes:
[weft-design-notes](https://github.com/Anshuman01000001/WEFT---Social-Media-Manager/tree/main/puja/02%20Architecture).

## Requirements

| Tool       | Version   | Notes                                                                      |
| ---------- | --------- | -------------------------------------------------------------------------- |
| Node       | 22.19+    | `.nvmrc` pins 22.                                                          |
| pnpm       | 11.25.0   | Pinned in `packageManager`. `corepack enable`, or `npm i -g pnpm@11.25.0`. |
| Git        | any       |                                                                            |
| Cloudflare | free tier | Only needed for the worker.                                                |

Electron downloads a ~100 MB binary. That is normal.

## Quickstart

```bash
git clone https://github.com/Anshuman01000001/WEFT-Social-Media-Manager.git
cd WEFT-Social-Media-Manager
pnpm install
pnpm setup        # downloads the Electron binary - see the note below
pnpm verify       # typecheck + lint + format check + tests
pnpm dev          # worker on :8787, Electron window opens
```

> **Why is `pnpm setup` a separate step?** Electron 45 no longer downloads
> its binary during `pnpm install` - the download is an explicit
> `install-electron` command. Rather than hide it in a lifecycle hook, it is
> a named script you run once, so nothing surprising happens during install.
> It is safe to re-run.

## Repository layout

```
weft/
├── apps/
│   ├── api/            Cloudflare Worker + D1 - the scheduler
│   └── desktop/        Electron + React + Vite - the client
├── packages/
│   └── shared/         Shared pure rules - no Electron, no SQL
├── docs/
└── .github/workflows/  CI, worker deploy, desktop release
```

## Scripts

Run from the repository root.

| Command                        | What it does                               |
| ------------------------------ | ------------------------------------------ |
| `pnpm dev`                     | Worker and desktop app together            |
| `pnpm dev:worker`              | Worker only (`wrangler dev`)               |
| `pnpm dev:desktop`             | Desktop app only (`electron-vite dev`)     |
| `pnpm build`                   | Build every package                        |
| `pnpm typecheck`               | `tsc --noEmit` in every package            |
| `pnpm lint` / `lint:fix`       | ESLint                                     |
| `pnpm format` / `format:check` | Prettier                                   |
| `pnpm test` / `test:watch`     | Vitest                                     |
| `pnpm test:coverage`           | Vitest with the 80% gate                   |
| `pnpm verify`                  | Typecheck, lint, formatting and unit tests |

## CI/CD

Three workflows in `.github/workflows/`:

| Workflow              | Triggers on            | What it does                                                                                                                                                      |
| --------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`              | every push, every PR   | Validates the workflow files, then lints, typechecks, tests and builds every package. Also dry-runs the Worker and applies the D1 migrations to a local database. |
| `deploy-worker.yml`   | push to `main`         | Applies the D1 migrations to the real database and deploys the Worker, then health-checks it.                                                                     |
| `release-desktop.yml` | manual or `v*.*.*` tag | Uploads NSIS, AppImage, DEB and DMG installers to Actions artifacts without publishing a release.                                                                 |

**Pull requests never deploy.** The deploy workflow only runs on `main`, and
only when the repository variable `DEPLOY_WORKER` is `true`.

### One-time setup on GitHub

- **Secrets** (Settings → Secrets → Actions): `CLOUDFLARE_ACCOUNT_ID` and
  `CLOUDFLARE_API_TOKEN`. Give the token Workers Scripts Edit and D1 Edit
  for the target account.
- **Variables** (Settings → Secrets → Actions → Variables):
  `WORKER_HEALTH_URL` (the full `https://` health endpoint) and
  `DEPLOY_WORKER` (set to `true` last).
- **Environment**: create one called `production`, restricted to `main`.
- **Branch protection**: require the `verify` check on `main`.

The first deployment is manual - run **Deploy Worker** from the Actions tab on
`main` once the secrets and variables are in place.

## Further reading

- [docs/architecture.md](docs/architecture.md) - how the three pieces fit together
- [docs/local-development.md](docs/local-development.md) - full setup, including Cloudflare
- [CONTRIBUTING.md](CONTRIBUTING.md) - branching, commits, CI/CD and working conventions
