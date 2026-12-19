# Local development

The full setup, including the Cloudflare side. Written for the second person
on this project.

## 1. Prerequisites

- Node 22.19+ - `nvm install && nvm use` picks up `.nvmrc`
- pnpm 11.25.0 - `corepack enable`, or `npm i -g pnpm@11.25.0`
- A Cloudflare account - the free tier is enough to start

Check: `node -v` and `pnpm -v`.

## 2. Clone and install

```bash
git clone https://github.com/Anshuman01000001/WEFT-Social-Media-Manager.git
cd WEFT-Social-Media-Manager
pnpm install
```

`pnpm install` pulls the dependencies. It does **not** download the
Electron binary - Electron 45 makes that an explicit step:

```bash
pnpm setup
```

That runs `install-electron`, which fetches the ~100 MB runtime. It is safe
to re-run, and it is the only step that needs the network a second time.

Verify the scaffold before writing anything:

```bash
pnpm verify
```

That runs the typecheck, ESLint, the Prettier check and the test suite. All
four should pass on a fresh clone. If they do not, the problem is the
environment rather than your code - fix that first.

## 3. The desktop app

```bash
pnpm dev:desktop
```

An Electron window opens with a placeholder screen. The renderer has HMR; the
main and preload processes restart when you change them.

## 4. The worker

### 4.1 Create the D1 database

```bash
cd apps/api
pnpm exec wrangler login
pnpm exec wrangler d1 create weft
```

That prints a `database_id`. Put it in `apps/api/wrangler.toml`, replacing
`00000000-0000-0000-0000-000000000000`.

### 4.2 Set the secrets

Secrets are **not** in `wrangler.toml` and **not** in git.

```bash
pnpm exec wrangler secret put API_KEY          # a long random string
pnpm exec wrangler secret put SMTP_USER        # the Gmail address that sends
pnpm exec wrangler secret put SMTP_APP_PASSWORD
```

Generate the API key with `openssl rand -hex 32`.

For local development, `wrangler dev` reads `apps/api/.dev.vars` instead:

```bash
cp .dev.vars.example .dev.vars
```

### 4.3 Apply the migrations locally

```bash
pnpm exec wrangler d1 migrations apply DB --local
```

### 4.4 Run it

```bash
pnpm dev:worker
```

`http://localhost:8787/health` should answer.

## 5. Both at once

```bash
pnpm dev
```

## 6. Deploying

The `deploy-worker.yml` workflow does this on `main`. To deploy by hand:

```bash
pnpm --filter @weft/api run deploy
```

See the CI/CD section of the README for the secrets and variables it needs.

## Troubleshooting

| Symptom                                               | Likely cause                                                                                   |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm install` fails                                  | Network or proxy.                                                                              |
| `pnpm: Command failed with exit code 1: pnpm install` | The lockfile is out of step with a package.json. Run `pnpm install` and commit the lockfile.   |
| `pnpm exec wrangler d1` asks you to log in            | Run `pnpm exec wrangler login`.                                                                |
| `Cannot find module '@weft/shared'`                   | You are not in the repo root, or `pnpm install` has not been run.                              |
| The Electron window is blank                          | The renderer failed to build. Run `pnpm --filter @weft/desktop run build` and read the output. |
| The worker cannot find the database                   | `database_id` is still the placeholder in `wrangler.toml`.                                     |
| A cron change does not take effect                    | Cloudflare propagates cron changes for up to 15 minutes.                                       |

### `npm audit` reports 13 vulnerabilities

All of them come from `electron-builder`'s dependency tree - `tar@7` and its
dependencies - and none of them ship in the app. They are build-time tools
that unpack Electron's own signed release archive.

`tar@8` fixes the advisories, but `electron-builder` pins `tar@^7.5.7` and
npm will not override a version outside a dependency's declared range, so
there is nothing to fix here without breaking the packaging step. Re-check
when `electron-builder` moves to `tar@8`; do not force it with an
`overrides` block.

### pnpm says build scripts were ignored

pnpm refuses to finish an install if a dependency has a build script that has
not been allowed in `pnpm-workspace.yaml`. The three that ask are allowed
there already:

- `esbuild` - the bundler binary behind Vite and Vitest
- `workerd` - the Cloudflare Workers runtime
- `electron-winstaller` - picks the right 7za for the platform (Windows builds)

If pnpm ever adds another one, add it to `allowBuilds` in
`pnpm-workspace.yaml` rather than running `pnpm approve-builds` blindly.
