# Cadence Desktop — Agent Rules

Tauri v2 shell for Windows and Linux (Ubuntu). It embeds the built frontend SPA and adds OS features: keyring, global shortcuts, native menu, tray, notifications, auto-update.

- No product UI or logic here. It lives in the frontend under `app/platform/`; see `apps/frontend/AGENTS.md`.
- Rust lives in `src-tauri/src/lib.rs`. `main.rs` is the entry only; never remove its Windows console-hiding attribute.
- Never hand-edit `src-tauri/gen/` (generated).
- oxlint doesn't cover Rust. `typecheck` runs `cargo fmt --check` and `cargo clippy -D warnings`; treat any warning as a failure.
- Area skills (in root `.agents/skills/`): `tauri-v2`.

## Version

- The version lives only in the root `package.json`.
- `scripts/sync-version.mjs` copies it into `tauri.conf.json` and `Cargo.toml`/`.lock` before `build`, `build:debug` and `typecheck`.
- Never edit the version in those files.

## Rust shell

- `tauri_plugin_single_instance` registers first. A second launch focuses the running window.
- Use `#[cfg(desktop)]` only for desktop-only code: single instance, global shortcuts, menu, keyring, OAuth loopback, window state. Keep the other plugins cross-platform; Tauri mobile is a future target.
- `#[cfg(windows)]` code: Efficiency mode, the tray, the Jump List, autostart.
- `#[cfg(target_os = "linux")]` code: `WEBKIT_DISABLE_DMABUF_RENDERER=1` on NVIDIA and WSLg GPUs, set first in `run()` (the DMABUF renderer drops dialogs to ~35fps there). WebKit treats any value, even `0`, as disabled, so there is no opt-out.
- Rust never changes app state. It calls `emit_desktop_command(app, "<command>", value)`, and the frontend handles the command.
- A new menu item or shortcut needs both the Rust emit and the frontend handler. One without the other is a dead button.
- Keep app commands (`store_*`, `take_launch_command`, `save_text_as`) narrow: validated names, never a path from the webview.

**Windows background delivery (tray)**
- Opt-in. Read once at startup from `backgroundDelivery` in `cadence_desktop_preferences.dat`.
- A change takes effect on the next launch, never mid-session.
- Close hides to tray only if the tray has existed since startup. A tray must never appear late, or the person loses their way back in.

## Capabilities and CSP

- `src-tauri/capabilities/*.json` is the only grant of what the webview may call. Anything unlisted is refused at runtime.
- A new plugin API needs its exact permission added; nothing broader.
- Windows-only plugins (autostart) go in the `windows-background` capability (`"platforms": ["windows"]`).
- The desktop CSP (`tauri.conf.json` › `app.security.csp`) is separate from the web's `apps/frontend/public/_headers`. A new external host goes in both, by hand.

## Release

- Release only via `pnpm release` at the repo root. Never hand-roll an artifact.
- The `vX.Y.Z` tag runs `.github/workflows/cadence-desktop-release.yml`. It builds Windows (NSIS) and Linux (AppImage, deb, rpm) and signs the update.
- Linux builds on ubuntu-22.04 to keep the glibc floor low.
- The updater installs quietly on Windows (per-user installer, no elevation).

## Dev and tests

- Run and test through the root commands in the root `AGENTS.md`. `tauri.conf.json` has no `beforeDevCommand`, because turbo starts the frontends and API before `tauri dev`.
- Clippy checks the host OS only. `#[cfg(windows)]` code is checked on Windows CI, or locally with `--target x86_64-pc-windows-gnu` plus MinGW and `windres`.
- `pnpm test:desktop` needs `tauri-driver` (`cargo install tauri-driver --locked`). It sets `VITE_DESKTOP_E2E=true`, which adds the test bridge; CI sets it in the job env instead, because Windows shells can't.
- Playwright MCP can't reach the desktop WebView. Drive it with `tauri-driver` and `selenium-webdriver` as `tests/e2e/smoke.test.mjs` does, with a `timeout` on every run.
- A plain `cargo build` binary loads `devUrl` (8790) and shows a blank page unless that dev server runs; `pnpm turbo run build:debug --filter=@cadence/desktop` embeds the current frontend instead.
- Check a binary's date before testing it: `src-tauri/target/*/cadence-desktop` can be weeks old and embed an old frontend.
- Desktop builds write `apps/frontend/build-desktop`, beside the web `build`, because `react-router.config.ts` picks the folder from `VITE_RUNTIME_TARGET`. `beforeBuildCommand` asks turbo for it, so an unchanged frontend is a cache hit.
- The desktop app can't sign in under `tauri-driver`, because sign-in goes through Mistwood in the system browser. Test signed-in screens in the browser, and use the WebView only for what differs: rendering and native APIs.
- Under WSL the WebView renders through WSLg (`/dev/dxg`), so its frame times aren't native Linux; `libEGL warning` lines there are noise.
- `cargo test` covers the launch-flag allowlist.

## Profiling memory

- The Rust side has two profiling-only paths; neither is in shipped builds.
- `cargo build --profile profiling` is release plus symbols, for heaptrack or Instruments.
- `--features devtools` opens the WebView inspector for heap snapshots; the default release build has none.
- `--features dhat` swaps in the dhat allocator and writes a dhat heap profile (dhat-heap.json) on exit, for future RAM instrumentation.
- Profile the WebView separately (WebView2 on Windows, WebKitGTK on Linux); the Rust shell is thin.

## New native behaviour

1. Can it stay web code behind `app/platform/`? Prefer that.
2. Add the plugin to `Cargo.toml` and register it in `lib.rs`, with the right `cfg`.
3. Add the exact permission to `capabilities/`.
4. Menu item or shortcut: Rust emit plus frontend handler.
5. New external host: both CSPs.
6. Run `typecheck`. If behaviour changed, run `e2e:smoke` too.
