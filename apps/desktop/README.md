# Electron desktop

The WEFT client. TypeScript, React and Vite in the renderer, Electron as the
shell.

After building, `package` writes installers under `release/` on each native OS.

| Platform | What it builds                      | Where it runs                                                                         |
| -------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| Linux    | AppImage, DEB, RPM, tar.gz          | AppImage: nearly any distro. DEB: Debian family. RPM: Fedora family. tar.gz: anywhere |
| Windows  | NSIS installer, portable executable | Windows 64-bit                                                                        |
| macOS    | Intel and Apple Silicon DMG and ZIP | macOS                                                                                 |

The AppImage runs without installing anything, so it is the one to try first
on an unfamiliar distro. The DEB covers Debian, Ubuntu, Mint, Pop!_OS and
elementary; the RPM covers Fedora, RHEL, CentOS Stream, Rocky, Alma and
openSUSE; the tar.gz is a folder that runs wherever the others do not fit.

The GitHub workflow builds all of them on their own runners and uploads them
as Actions artifacts. A version tag (`v0.1.0`) is what triggers a build.

```bash
pnpm dev        # the app, with HMR
pnpm build      # bundle into out/
pnpm package    # installers into release/
```

The Electron runtime is not downloaded by `pnpm install`. Run `pnpm setup` from
the repository root once.

## Signing

The builds are unsigned, so Windows SmartScreen warns on the installer and
macOS Gatekeeper warns on the app. To sign the Windows installers, put the
certificate in the repository secrets as `WIN_CSC_LINK` (a base64 `.pfx`) and
`WIN_CSC_KEY_PASSWORD`; electron-builder picks them up and the build stays
unsigned when the secrets are empty. The certificate never goes in the
repository.
