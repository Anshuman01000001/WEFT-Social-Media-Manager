# Local development

The full setup, including the Cloudflare side. Written for the second person
on this project.

## 1. Prerequisites

- Node 22.12+ - `nvm install && nvm use` picks up `.nvmrc`
- npm 10+ - it ships with Node
- A Cloudflare account - the free tier is enough to start

Check: `node -v` and `npm -v`.

## 2. Clone and install

```bash
git clone https://github.com/Anshuman01000001/WEFT-Social-Media-Manager.git
cd WEFT-Social-Media-Manager
npm install
```

`npm install` pulls the dependencies. It does **not** download the
Electron binary - Electron 45 makes that an explicit step:

```bash
npm run setup
```

That runs `install-electron`, which fetches the ~100 MB runtime. It is safe
to re-run, and it is the only step that needs the network a second time.

Verify the scaffold before writing anything:

```bash
npm run verify
```

That runs the typecheck, ESLint, the Prettier check and the test suite. All
four should pass on a fresh clone. If they do not, the problem is the
environment rather than your code - fix that first.

## 3. The desktop app

```bash
npm run dev:desktop
```

An Electron window opens with a placeholder screen. The renderer has HMR; the
main and preload processes restart when you change them.

## 4. The worker

### 4.1 Create the D1 database

```bash
cd apps/worker
npx wrangler login
npx wrangler d1 create weft
```

That prints a `database_id`. Put it in `apps/worker/wrangler.toml`, replacing
`REPLACE_WITH_YOUR_D1_DATABASE_ID`.

### 4.2 Set the secrets

Secrets are **not** in `wrangler.toml` and **not** in git.

```bash
npx wrangler secret put API_KEY          # a long random string
npx wrangler secret put SMTP_USER        # the Gmail address that sends
npx wrangler secret put SMTP_APP_PASSWORD
```

Generate the API key with `openssl rand -hex 32`.

For local development, `wrangler dev` reads `apps/worker/.dev.vars` instead:

```bash
cp .dev.vars.example .dev.vars
```

### 4.3 Apply the migrations locally

```bash
npx wrangler d1 migrations apply DB --local
```

### 4.4 Run it

```bash
npm run dev:worker
```

`http://localhost:8787/health` should answer.

## 5. Both at once

```bash
npm run dev
```

## 6. Deploying

Not needed for the demo, but:

```bash
npm run deploy --workspace @weft/worker
```

## Troubleshooting

| Symptally                           | Likely cause                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm install` fails on Electron     | Network or proxy. Set `ELECTRON_MIRROR` and retry.                                               |
| `wrangler d1` asks you to log in    | Run `npx wrangler login`.                                                                        |
| `Cannot find module '@weft/engine'` | You are not in the repo root, or `npm install` has not been run.                                 |
| The Electron window is blank        | The renderer failed to build. Run `npm run build --workspace @weft/desktop` and read the output. |
| The worker cannot find the database | `database_id` is still the placeholder in `wrangler.toml`.                                       |
| A cron change does not take effect  | Cloudflare propagates cron changes for up to 15 minutes.                                         |

### `npm audit` reports 13 vulnerabilities

All of them come from `electron-builder`'s dependency tree - `tar@7` and its
dependencies - and none of them ship in the app. They are build-time tools
that unpack Electron's own signed release archive.

`tar@8` fixes the advisories, but `electron-builder` pins `tar@^7.5.7` and
npm will not override a version outside a dependency's declared range, so
there is nothing to fix here without breaking the packaging step. Re-check
when `electron-builder` moves to `tar@8`; do not force it with an
`overrides` block.

### npm says install scripts were blocked

npm 12 blocks dependency lifecycle scripts unless they are allowlisted. The
three it flags - `esbuild`, `workerd` and `electron-winstaller` - all ship
their platform binaries as optional dependencies, so the blocked scripts are
not needed and the toolchain works. If a build fails with a missing binary,
allow the script then:

```bash
npm install-scripts approve esbuild
```
