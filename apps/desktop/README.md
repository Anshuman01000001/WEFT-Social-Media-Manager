# Electron desktop

The WEFT client. TypeScript, React and Vite in the renderer, Electron as the
shell.

The `package` script writes an EXE on Windows and an AppImage on Linux under
`release/`. Automatic publishing is disabled in the packager - the release
workflow publishes to GitHub Releases instead.

```bash
pnpm dev        # the app, with HMR
pnpm build      # bundle into out/
pnpm package    # installers into release/
```

The Electron runtime is not downloaded by `pnpm install`. Run `pnpm setup` from
the repository root once.
