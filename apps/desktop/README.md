# Electron desktop

The WEFT client. TypeScript, React and Vite in the renderer, Electron as the
shell.

After building, `package` writes installers under `release/` on each native OS.
Linux builds AppImage and DEB, Windows builds NSIS, and macOS builds Intel and
Apple Silicon DMGs and ZIPs. The GitHub workflow uploads installers as Actions
artifacts only. See [HANDOFF.md](../../HANDOFF.md) for testing and signing.

```bash
pnpm dev        # the app, with HMR
pnpm build      # bundle into out/
pnpm package    # installers into release/
```

The Electron runtime is not downloaded by `pnpm install`. Run `pnpm setup` from
the repository root once.
