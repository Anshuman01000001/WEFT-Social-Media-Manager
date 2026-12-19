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

1. **Read the vault note** for the area you are touching. The notes are the
   spec; this repository is the implementation. If the two disagree, fix the
   note first.
2. **Write the test first.** The engine is pure, so its tests are cheap and
   fast. Use `ManualClock` from `@weft/engine` - never `Date.now()`.
3. **Then the code.**
4. **Run `npm run verify`** before you push.
5. **Open a PR.**

## Rules that are not negotiable

- **The engine stays pure.** No Electron imports, no SQL and no `Date.now()`
  in `packages/engine`. It takes an injected `Clock`. If you need the time,
  ask the clock.
- **Only the worker writes.** The desktop app reads state and sends commands.
  It does not decide deadlines, and it does not write to the database.
- **No `any`.** If you genuinely need one, leave a comment saying why.
- **No secrets in the repository.** Use `.dev.vars` and safeStorage, both of
  which are gitignored.
- **No feature work without a failing test first.** The engine is pure, so
  there is no excuse.

## Style

- Prettier decides formatting. Run `npm run format`.
- ESLint decides the rest. Run `npm run lint:fix`.
- Files stay small and focused; one idea per module.
- Prefer immutable updates over in-place mutation.

## Tests

- Coverage gate: 80% on `packages/engine`. Run `npm run test:coverage`.
- New engine behaviour arrives with a test that failed before the code
  existed.
- The worker's scheduler integration test lives with the worker; the
  renderer's tests will need a DOM environment - see the note in
  `vitest.config.ts`.
