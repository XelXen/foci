# foci

Ambient, local-first focus companion for Windows 11. A three-level edge interface
(ambient edge → magnetic peek pill → translucent panel), a durable focus/task/timer
core, a contribution graph and a growing plant.

## Status

v0.1 feature-complete vertical slice. The deterministic core (tasks, sessions, timers,
reminders, stats, garden, settings, opt-in activity observation) is implemented in Rust
with SQLite and unit-tested. The desktop app launches on Windows, and a signed-out,
local-only build is produced by `pnpm app:build`. Manual overlay checks (click-through,
multi-monitor, DPI, fullscreen, lock/sleep) still require a human at the machine; see
`WORKLOG.md` for exactly what was and was not exercised.

## Toolchain (verified on this machine)

- Windows 11 Pro x64, WebView2 158
- Node 24.3.0, pnpm 11.5.1
- Rust 1.96.1 (MSVC)

## Commands

```bash
pnpm install          # install frontend deps
pnpm dev              # renderer only, browser preview mode (in-memory demo state)
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest (frontend helpers)
pnpm lint             # eslint (flat config, typescript-eslint)
pnpm format           # prettier --write
pnpm format:check     # prettier --check (CI gate)
pnpm build            # typecheck + vite build to dist/
pnpm app:dev          # Tauri desktop app (native windows)
pnpm app:build        # Tauri bundle (MSI + NSIS installers)
pnpm test:rust        # cargo test
pnpm lint:rust        # cargo clippy --all-targets -- -D warnings
pnpm fmt:rust:check   # cargo fmt --check
pnpm bench:nim        # NVIDIA NIM benchmark harness (needs NVIDIA_API_KEY in .env)
```

CI (`.github/workflows/ci.yml`) runs format, lint, typecheck, renderer tests and build,
Rust format, clippy, tests and build on `windows-latest`.

`NVIDIA_API_KEY` belongs only in the gitignored `.env`; it is used exclusively by the
benchmark harness. The renderer never receives it (`envDir: false` in Vite, and the AI
provider reads the key in the Rust core only).

## Layout

```text
src/                 renderer: windows/, modules/, lib/, state/, styles/
src-tauri/src/core/       domain types + deterministic state machine
src-tauri/src/persistence/ SQLite schema + migrations
src-tauri/src/services/    tasks, sessions, reminders, stats, garden, settings, activity
src-tauri/src/platform/    Windows adapter (pointer polling, no-activate overlays,
                           opt-in foreground-process + idle sampling)
src-tauri/src/ai/          provider interface + typed tool allowlist
src-tauri/src/commands.rs  typed Tauri IPC surface
scripts/bench-nim.ts       NIM benchmark harness
```

See `PLAN.md` for the full contract, `AGENTS.md` for operating rules, `WORKLOG.md` for
verified command results.
