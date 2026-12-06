# Desktop App

Codex-style Electron shell for `pi`, with Playwright E2E coverage organized by test lane.

macOS is the primary desktop UI verification target. Pull-request CI runs the Core suite on Linux under Xvfb and pushes to `main` run it on macOS; Windows CI validates packaging only. The Linux run does not establish native macOS behavior.

## Setup

Install workspace dependencies once:

```bash
corepack enable
pnpm install
```

Build the desktop app:

```bash
pnpm --filter @pi-gui/desktop build
```

Run the app in development:

```bash
pnpm --filter @pi-gui/desktop dev
```

`dev` now runs through `electron-vite`, so renderer edits hot-update in place and Electron `main` / `preload` changes trigger the appropriate reload or restart behavior automatically. The desktop dev launcher also rebuilds the shared workspace packages up front and keeps them in watch mode so Node-side package changes can be picked up without manual rebuilds.

Run the built app locally without packaging:

```bash
pnpm --filter @pi-gui/desktop preview
```

Package Linux deb and tar.gz archives for the host architecture (AMD64 or ARM64):

```bash
pnpm --filter @pi-gui/desktop run package:linux
```

Linux ARM64 releases run on `ubuntu-24.04-arm`, so native modules are built and tested on ARM64. Use `package:linux-arm64` on an ARM64 Linux host to select the architecture explicitly.

Package a macOS Universal DMG and ZIP (Apple Silicon + Intel):

```bash
pnpm --filter @pi-gui/desktop run package
```

To verify an existing package without rebuilding it, run `PI_APP_TEST_RELEASE_DIR=/absolute/path/to/release pnpm --filter @pi-gui/desktop run test:prod:packaged-existing`; this exercises startup and the integrated terminal.

The Swift notification helper is universal too. Local packaging expects signing/notarization credentials. The **Build Release** workflow overrides signing and notarization for unsigned public builds, verifies both Mach-O architectures and launches the packaged app with Playwright.

Package Windows installers locally:

```bash
pnpm --filter @pi-gui/desktop run package:win
```

Unpacked Windows build (faster iteration):

```bash
pnpm --filter @pi-gui/desktop run package:win:dir
```

On Windows, `package:win*` routes through `scripts/package-windows.mjs`, which redirects `ELECTRON_BUILDER_CACHE` / `LOCALAPPDATA` into `.cache/` under the repo. This avoids electron-builder failures when `pnpm` lives under a non-ASCII `%USERPROFILE%` or when Developer Mode / elevation is unavailable for winCodeSign symlink extraction. Linux and Windows packaging retry GitHub 502/503/504 downloads of Electron and electron-builder binaries (including winCodeSign) up to three times. Cached binaries stay in `ELECTRON_BUILDER_CACHE` (default `.cache/electron-builder` in the repo). CI runners do not keep that cache across jobs, so the retry covers a 504 on a cold runner. Set `ELECTRON_MIRROR` if Electron downloads are flaky in your region.

The `live` lane mixes deterministic runtime integration with opt-in real-provider tests. Real-provider tests require usable provider authentication; deterministic extension tests can run without it.

## Test Lanes

Use the smallest lane that matches the changed surface.

- `core`
  Background-friendly Electron UI coverage. This is the default lane for renderer, sidebar, composer, persistence, settings, skills, and worktree UI behavior.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e
  pnpm --filter @pi-gui/desktop run test:e2e:core
  ```

- `live`
  Runtime integration coverage, including local extension fixtures and opt-in real-provider tests. Inspect the selected spec and report skips: a green lane without real requests does not prove a provider conversation.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e:live
  ```

- `native`
  macOS OS-surface coverage such as folder pickers, image pickers, and real clipboard paste. This lane is foreground-only and can take focus.

  ```bash
  pnpm --filter @pi-gui/desktop run test:e2e:native
  ```

- `production`
  Opt-in higher-fidelity smokes that stay out of the default fast lanes. Use these for real-auth `live` checks, packaged `.app` launch, and real macOS open-panel coverage.

  ```bash
  pnpm --filter @pi-gui/desktop run test:core:auth-contract
  pnpm --filter @pi-gui/desktop run test:prod:packaged-smoke
  pnpm --filter @pi-gui/desktop run test:prod:applications-relaunch
  pnpm --filter @pi-gui/desktop run test:prod:release-zip-smoke
  pnpm --filter @pi-gui/desktop run test:prod:open-folder-real
  ```

Run core, live, and native together (production, dev, and demo are separate):

```bash
pnpm --filter @pi-gui/desktop run test:e2e:all
```

## What A Passing Check Proves

`pnpm check` at the repository root proves the static/unit baseline, not Electron, provider, or native behavior. Core Electron specs can use fixtures and injected events. Report fixture-backed Electron, deterministic runtime integration, real-provider conversation, native OS, and packaged-artifact evidence separately.

A visible send/stream/tool/restart journey must run against a real provider: skipped specs are not passes, and missing auth blocks conversation proof.

## Focus And Foreground Rules

- `core` and most `live` scripts set `PI_APP_TEST_MODE=background` for you. Agents normally should not set that env var manually.
- `native` scripts set `PI_APP_TEST_MODE=foreground` for you and may steal focus.
- If a native test fails, rerun it with a clean foreground window before assuming the product is broken.
- Picker tests rely on macOS Accessibility/UI scripting. If folder or image picker automation cannot type into the dialog, check system Accessibility permissions first.
- `production` open-panel coverage also relies on macOS Accessibility/UI scripting and should be run with the app kept frontmost.

## Playwright Vs Computer Use

Prefer the repo lanes first. They are deterministic, scriptable, and the right source of truth for normal development and CI.

- Use `core` when the behavior lives inside the Electron window and should stay background-friendly.
- Use `live` for runtime integration; select and enable real-provider specs when the behavior depends on an actual model run.
- Use `native` or `production` when the surface is a real macOS dialog, picker, clipboard path, installed `.app`, or packaged release artifact.

Use manual Computer Use smoke only as a complement, not a replacement.

- The reason to use Computer Use is product confidence, not determinism. It is useful when you want to see the real installed app behave correctly while minimizing disruption to the laptop.
- Keep Playwright as the primary regression signal. Computer Use should not replace lane coverage for `core`, `live`, `native`, or `production`, and it should not become a hidden repo dependency.
- Treat real open-folder and native file-picker checks in Computer Use as best-effort smoke coverage unless the workflow is explicitly being validated there.

## Targeted Commands

Use a targeted script while iterating.
Rerun the matching lane before closing for `core` and `live`.
For `native`, rerun the targeted native spec by default and expand to `test:e2e:native` only when the change touches shared native helpers, multiple native specs, or lane-wide native behavior.

```bash
pnpm --filter @pi-gui/desktop run test:core:worktrees
pnpm --filter @pi-gui/desktop run test:core:persistence
pnpm --filter @pi-gui/desktop run test:live:tool-calls
pnpm --filter @pi-gui/desktop run test:native:paste
pnpm --filter @pi-gui/desktop run test:native:open-folder
pnpm --filter @pi-gui/desktop run test:core:attach-image
pnpm --filter @pi-gui/desktop run test:core:auth-contract
pnpm --filter @pi-gui/desktop run test:prod:packaged-smoke
pnpm --filter @pi-gui/desktop run test:prod:applications-relaunch
pnpm --filter @pi-gui/desktop run test:prod:release-zip-smoke
pnpm --filter @pi-gui/desktop run test:prod:open-folder-real
```

For real-auth `live` specs, opt in explicitly:

```bash
PI_APP_REAL_AUTH=1 PI_APP_REAL_AUTH_SOURCE_DIR=/absolute/path/to/agent \
  pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/live/submit-run.spec.ts

PI_APP_REAL_AUTH=1 PI_APP_REAL_AUTH_SOURCE_DIR=/absolute/path/to/agent \
  pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/live/tool-calls.spec.ts
```

For dev-loop verification, use:

```bash
pnpm --filter @pi-gui/desktop run test:dev:reload
```

That spec launches the app in development mode, edits isolated probe modules for renderer/Electron/shared-package wiring, and proves the running window picks up the changes.

## Test Conventions

- Shared helpers live in [`tests/helpers/electron-app.ts`](./tests/helpers/electron-app.ts). Extend them instead of adding another Electron harness.
- Prefer real clicks, typing, keyboard shortcuts, and visible assertions.
- Avoid direct IPC shortcuts for visible behavior unless the user surface does not exist yet. If you must use one, document why the surface gap exists.
- `pasteTinyPng()` drives the renderer paste handler directly and is appropriate for background-safe coverage.
- `pasteTinyPngViaClipboard()` writes an image to the Electron clipboard and presses the platform paste shortcut. It belongs in foreground/native coverage.
- `tests/production/real-auth-contract.spec.ts` proves the default non-real-auth path still seeds a temporary fake-auth agent dir and keeps real-auth coverage opt-in.
- `tests/production/packaged-smoke.spec.ts` proves the packaged `.app` bundle launches and can start a thread through the real UI.
- `tests/production/applications-relaunch.spec.ts` proves an installed copy under `/Applications` launches and relaunches with persisted state.
- `tests/production/release-zip-smoke.spec.ts` proves the packaged release ZIP can be extracted to a temp download-style path and launched through the real UI before publish.
- `tests/production/open-folder-real.spec.ts` proves the real macOS open panel can add a workspace through the empty-state button.

## Lane Map

- `tests/core`: deterministic in-window behavior
- `tests/live`: deterministic runtime integration and opt-in real-provider behavior
- `tests/native`: macOS OS-surface behavior
- `tests/production`: opt-in higher-fidelity smokes kept out of the default lane globs

Future agents should start by reading this file, `apps/desktop/tests/AGENTS.md`, and the scripts in `apps/desktop/package.json`.

## Release 1.1.1

`.github/workflows/dmg.yml` now runs **Build Release** for macOS Universal, Linux AMD64/ARM64, and Windows x64. Push `v1.1.1` after updating both product versions. Manual dispatch builds downloadable Actions artifacts without publishing a GitHub Release.

Linux ships `.deb` and `.tar.gz`, not AppImage: the current AppImage tool bundle fails on hosted runners due to incompatible glibc libraries. Linux updates are manual. Both native Linux runners verify archive architecture, Debian metadata, install/upgrade, node-pty execution, launch under Xvfb, and removal. Windows verifies NSIS installation and portable extraction. macOS and Windows releases are unsigned; macOS is not notarized.

Each build stages an exact file list with SHA-256/SHA-512 hashes. Publication waits for all four candidates and validates the combined file set, version and commit before uploading installers and updater metadata. macOS includes a Universal ZIP for updates; Windows uses the NSIS installer. Linux archives have integrity manifests but no automatic-update feed.
