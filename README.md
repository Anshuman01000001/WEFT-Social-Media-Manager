# WEFT

A workflow-loop desktop app for a clothing brand: workflows repeat on a
schedule, each workflow is made of steps with deadlines, and finishing a step
early earns banked minutes.

**Status: foundations only.** This repository is a working scaffold - it
installs, typechecks, lints, tests and builds - but the product logic is not
written yet. Nothing here implements a workflow. That is deliberate: this is
the ground floor two people start from, not the app.

## Architecture in one paragraph

The schedule, the database and the email sender live in a **Cloudflare
Worker** (D1 plus a 1-minute Cron Trigger). The **Electron app** is a client:
it pulls state over HTTPS and pushes every write back. The rules live in **one
shared pure TypeScript package** used by both halves, so the UI and the
scheduler cannot disagree.

The reasoning behind each choice is kept separately as design notes:
[weft-design-notes](https://github.com/Anshuman01000001/WEFT---Social-Media-Manager/tree/main/puja/02%20Architecture).

## Requirements

| Tool       | Version   | Notes                                                |
| ---------- | --------- | ---------------------------------------------------- |
| Node       | 22.12+    | `.nvmrc` pins 22. `npm` 10+ ships with it.           |
| npm        | 10+       | This repo uses **npm workspaces**. No pnpm, no yarn. |
| Git        | any       |                                                      |
| Cloudflare | free tier | Only needed for the worker.                          |

Electron downloads a ~100 MB binary. That is normal.

## Quickstart

```bash
git clone https://github.com/Anshuman01000001/WEFT-Social-Media-Manager.git
cd WEFT-Social-Media-Manager
npm install
npm run setup       # downloads the Electron binary - see the note below
npm run verify      # typecheck + lint + format check + tests
npm run dev         # worker on :8787, Electron window opens
```

> **Why is `npm run setup` a separate step?** Electron 45 no longer downloads
> its binary during `npm install` - the download is an explicit
> `install-electron` command. Rather than hide it in a lifecycle hook, it is
> a named script you run once, so nothing surprising happens during install.
> It is safe to re-run.

The desktop app starts without a Cloudflare account. The worker needs one -
see [docs/local-development.md](docs/local-development.md) for the full setup,
including creating the D1 database and setting the secrets.

## Repository layout

```
weft/
├── apps/
│   ├── desktop/        Electron + React + Vite - the client
│   └── worker/         Cloudflare Worker + D1 - the scheduler
├── packages/
│   └── engine/         Shared pure rules engine - no Electron, no SQL
├── docs/
└── .github/workflows/  CI
```

## Scripts

Run from the repository root.

| Command                           | What it does                            |
| --------------------------------- | --------------------------------------- |
| `npm run dev`                     | Worker and desktop app together         |
| `npm run dev:worker`              | Worker only (`wrangler dev`)            |
| `npm run dev:desktop`             | Desktop app only (`electron-vite dev`)  |
| `npm run build`                   | Compile-check the worker, build the app |
| `npm run typecheck`               | `tsc --noEmit` in every package         |
| `npm run lint` / `lint:fix`       | ESLint                                  |
| `npm run format` / `format:check` | Prettier                                |
| `npm test` / `test:watch`         | Vitest                                  |
| `npm run test:coverage`           | Vitest with the 80% gate                |
| `npm run verify`                  | Everything CI runs, in one command      |

## Further reading

- [docs/architecture.md](docs/architecture.md) - how the three pieces fit together
- [docs/local-development.md](docs/local-development.md) - full setup, including Cloudflare
- [CONTRIBUTING.md](CONTRIBUTING.md) - branching, commits and working conventions
