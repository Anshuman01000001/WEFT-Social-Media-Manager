# WEFT development guide

For Codex and Claude Code, read [HANDOFF.md](HANDOFF.md) and [CONTRIBUTING.md](CONTRIBUTING.md) first. Check Git status, both diffs and untracked files. Preserve other work. The original scaffold docs lag the implementation. Design notes live under `../system-notes/WEFT---Social-Media-Manager/puja/` on this machine. Check Jira for current scope before claiming completion.

## Boundaries

- `packages/shared` owns pure rules and types. Inject a Clock, test with ManualClock. Keep SQL, Electron and wall-clock reads out.
- `apps/api` owns D1 and the scheduled tick. Use the Worker clock for both real and scaled time. Store UTC milliseconds. Add forward migrations after 0002 and preserve existing rows. Never repeat the destructive replacement in 0002.
- `apps/desktop` uses Electron main → isolated preload → React, Zustand and Tailwind. Keep credentials and network calls in main. Expose typed operations only. Development defaults to in-memory samples. Packaged apps require cloud mode.
- Use strict TypeScript, small modules, immutable updates and colocated Vitest tests. Write a failing test first. Use feature branches and conventional commits with issue IDs.

## Commands

Use Node 22.19+ and pnpm 11.25.0. From the root run `pnpm install --frozen-lockfile` and `pnpm run setup` for a fresh checkout.

- `pnpm run dev:desktop` starts Electron with HMR. `pnpm run dev` also starts Wrangler.
- `pnpm --dir apps/api run dev:demo` resets only local demo state and runs the accelerated clock.
- `pnpm exec vitest run focus scheduler` runs targeted tests. `pnpm run verify`, `pnpm run test:coverage` and `pnpm run build` cover validation, the shared coverage gate and production builds. The Worker build is a dry run.
- After building, run `pnpm --dir apps/desktop run package` on the target OS. Outputs are under `apps/desktop/release/`.

Use local D1 for tests. Do not deploy, push, publish, update Jira or change production without explicit approval. Relevant main-branch changes can deploy automatically.
