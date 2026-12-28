# Contributing

Two people are working on this. The rules below exist so that neither of us
has to guess what the other did.

## Branching

- `main` is always green. Never commit to `main` directly.
- Branch names: `feat/<what>`, `fix/<what>`, `docs/<what>`, `chore/<what>`.
- Open a PR when the branch is ready. The other person reviews it.

## Commits

Conventional commits:

```
feat: add the loop cadence to the engine
fix: stop the tick double-opening a run
docs: explain the missed-cycle rule
```

## The loop we work in

1. **Read the design notes** for the area you are touching. They explain the
   reasoning; this repository is the implementation.
2. **Write the test first.** The shared package is pure, so its tests are
   cheap and fast. Use `ManualClock` from `@weft/shared` - never `Date.now()`.
3. **Then the code.**
4. **Run `pnpm run verify`** before you push.
5. **Open a PR.**

## Rules that are not negotiable

- **The shared package stays pure.** No Electron imports, no SQL and no
  `Date.now()` in `packages/shared`. It takes an injected `Clock`. If you need
  the time, ask the clock.
- **Only the worker writes.** The desktop app reads state and sends commands.
  It does not decide deadlines, and it does not write to the database.
- **No `any`.** If you genuinely need one, leave a comment saying why.
- **No secrets in the repository.** Use `.dev.vars` and safeStorage, both of
  which are gitignored.
- **No feature work without a failing test first.** The shared package is
  pure, so there is no excuse.

## Style

- Prettier decides formatting. Run `pnpm run format`.
- ESLint decides the rest. Run `pnpm run lint:fix`.
- Files stay small and focused; one idea per module.
- Prefer immutable updates over in-place mutation.

## Tests

- Coverage gate: 80% on `packages/shared`. Run `pnpm run test:coverage`.
- New behaviour arrives with a test that failed before the code existed.
- The worker's scheduler integration test lives with the worker; the
  renderer's tests will need a DOM environment - see the note in
  `vitest.config.ts`.

## CI/CD

CI validates the workflow files on branch pushes and pull requests. Require
the `verify` check in main's branch rules to block failing merges.

Use **Node 22.19+** and **pnpm 11.25.0**. Each package in `apps/api`,
`apps/desktop` or `packages/shared` becomes active when its `package.json`
appears, and must provide `lint`, `typecheck`, `test` and `build` scripts.
Run `pnpm install` at the root and commit `pnpm-lock.yaml`. CI installs with
a frozen lockfile and builds `packages/shared` first.

### Worker

Follow `apps/api/README.md`. Create the D1 database and set its ID in
Wrangler. Test locally with `pnpm exec wrangler d1 migrations apply DB
--local` from `apps/api`. Keep migrations compatible with the previous
Worker, because a code rollback leaves the schema in place.

Restrict the production environment to `main`. Add `CLOUDFLARE_ACCOUNT_ID`
and `CLOUDFLARE_API_TOKEN` (Workers Scripts Edit and D1 Edit for the target
account) as environment secrets, and `WORKER_HEALTH_URL` as the full HTTPS
health endpoint variable. Keep runtime secrets in Cloudflare. Set the
repository variable `DEPLOY_WORKER` to `true` last. Run **Deploy Worker**
manually on `main` for the first deployment. Subsequent API, shared or
dependency changes on `main` trigger it automatically. Check the health
endpoint and the logs after any failure.

### Desktop

Follow `apps/desktop/README.md`. Test packaging locally before pushing a
matching version tag such as `v1.0.0` on a reviewed `main` commit. The workflow uploads
installers as Actions artifacts. Public release is a separate manual decision. Signing is not
configured. Protect version tags, and configure signing before public
distribution.
