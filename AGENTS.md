# AGENTS.md — Persistent Project Instructions

## Project identity

**foci** is a local-first desktop focus companion. Its signature is a three-level edge interface: ambient edge presence → magnetic icon-only peek pill → modular translucent sidebar. The peek may be pinned temporarily as a compact timer/task overlay. The product also includes tasks, timers, reminders, focus history, a contribution graph, a growing plant, and a permission-aware AI assistant.

Read `PLAN.md` for the full product and engineering contract. Read `PROMPT.md` for the current autonomous build mission. This file is the concise operational memory for every future agent.

## Non-negotiable product invariants

- Invisible by default. The app must not compete with the user's work.
- Calm, adaptive glass; not Material Design, not colorful opaque dashboard cards.
- No thick/opaque borders. Use native backdrop composition where possible and a neutral translucent fallback otherwise.
- No forced app blocking, guilt popups, or permanent plant death by default.
- Inactivity is not proof of distraction. Possible drift is a confidence estimate, not a fact.
- No keylogging, clipboard surveillance, continuous screenshot collection, or hidden screen recording.
- Screen capture is user-initiated and permission-gated. Remote transmission is explicitly disclosed.
- Timers, tasks, reminders, focus state, points, garden growth, and statistics are deterministic application state, never LLM-owned state.
- The app remains useful offline and without an AI provider/key.
- Do not claim a test, native behavior, benchmark, or production status without evidence.

## Design rules

- Default to neutral smoke/graphite/warm-frost surfaces with adaptive text contrast.
- Let the actual desktop/backdrop contribute color where native composition allows it. Do not continuously screenshot the desktop to sample colors.
- Color is sparse and semantic: subtle green for on-track/growth, muted amber for uncertain drift, restrained red only for sustained high-confidence possible drift.
- Use rounded capsules, layered translucency, soft shadows, low-alpha highlights, clear hierarchy, and restrained physical motion.
- No persistent sparkle, excessive shimmer, heavy blur that harms readability, or low-contrast text.
- The narrow pill is icon-first and contains no full sentences.
- Support reduced motion, keyboard navigation, high DPI, and accessible names for icon-only controls.

## Architecture defaults

- Initial platform: Windows 11 x64. Keep a clean OS adapter boundary for future macOS support.
- Stack as implemented: Tauri 2.13, Rust 1.96, React 19, TypeScript 5.9, Vite 8, SQLite via `rusqlite` (bundled), CSS variables + CSS Modules.
- Native responsibilities belong in OS adapters: overlays, pointer/edge tracking, foreground-window metadata, screen capture, shortcuts, notifications, sleep/resume.
- Domain/business logic belongs in Rust services. React is a view layer.
- Use typed Tauri commands/events and migrations. The renderer never owns timer/session truth.
- Timer truth comes from persisted timestamps/deadlines, never an in-memory UI interval.
- Points use an append-only, idempotent reward ledger.
- The AI has a narrow typed tool allowlist; no direct SQL, shell, arbitrary filesystem or network tool.

## Privacy and secrets

- Store provider secrets in OS secure storage, never frontend storage, SQLite plaintext, logs, or source control.
- `NVIDIA_API_KEY` is for live benchmarking only and must never be committed or exposed to the UI.
- Use synthetic/public screenshots for NIM model benchmarking.
- NVIDIA free NIM endpoints are for prototyping/testing unless production license and terms are explicitly resolved. Keep model providers replaceable.
- Do not log raw screenshots, full screen text, or private AI context.
- Vite runs with `envDir: false`, so no `.env` value can reach the renderer bundle.

## Agent workflow

1. Read `PLAN.md`, `PROMPT.md`, this file, and `WORKLOG.md` before continuing.
2. Inspect current Git state and run baseline checks before edits.
3. Work in small vertical slices with acceptance criteria.
4. Run relevant format/lint/typecheck/unit/integration/native tests after each slice.
5. Review diffs for secrets, dead controls, placeholders, unnecessary dependencies, and unrelated changes.
6. Update `PLAN.md` milestone status and `WORKLOG.md` with real commands/results.
7. Update this file when durable architecture, commands, platform behavior, privacy rules, or current handoff state changes.
8. Commit coherent work when Git is available; do not rewrite user history.
9. Never mark untested native behaviors as verified.

## Current execution defaults

- Implement Windows 11 first. Do not claim macOS parity without a macOS build and manual tests.
- Build and validate the edge interaction before advanced AI features.
- Build deterministic focus/tasks/timer persistence before LLM orchestration.
- Add AI only through an abstraction and permission-aware tool registry.
- Benchmark NIM models with a reproducible suite; do not choose based on marketing claims.

## Commands and project map

Verified on this machine on 2026-12-06 (Windows 11 Pro 10.0.26300 x64, Node 24.3.0, pnpm 11.5.1, Rust 1.96.1, WebView2 158). `cargo tauri` is not installed; use the `@tauri-apps/cli` devDependency via `pnpm tauri`.

Run from the repository root:

- Install: `pnpm install` — verified (lockfile `pnpm-lock.yaml` generated).
- Renderer dev (browser, no native windows): `pnpm dev` — verified, serves `http://127.0.0.1:5183`, HTTP 200.
- Typecheck: `pnpm typecheck` — verified, exit 0.
- Frontend tests: `pnpm test` (`vitest run`) — verified, passes.
- Build (renderer): `pnpm build` — verified, writes `dist/`.
- Lint: `pnpm lint` (eslint 10 flat config + typescript-eslint) — verified, exit 0.
- Format: `pnpm format` / `pnpm format:check` (prettier 3) — verified, exit 0.
- Rust tests: `cd src-tauri && cargo test` — verified, 65 passed (one `--ignored` foreground probe is run manually).
- Rust binary compile: `cd src-tauri && cargo build` — verified, exit 0.
- Rust lint/format: `cd src-tauri && cargo clippy --all-targets -- -D warnings` and `cargo fmt --all -- --check` — verified, exit 0.
- Desktop dev: `pnpm app:dev` — verified to launch: `foci.exe` runs with window title `foci` and creates `%APPDATA%\app.foci.desktop\foci.db`. Overlay *behavior* is still unverified.
- Desktop package: `pnpm app:build` — verified, produces `src-tauri/target/release/bundle/msi/foci_0.1.0_x64_en-US.msi` and `.../nsis/foci_0.1.0_x64-setup.exe`; the release `.exe` launches. Install/uninstall not tested.
- NIM benchmark: `pnpm bench:nim` (needs `NVIDIA_API_KEY` in git-ignored `.env`) — verified with live calls; see `docs/benchmarks/`.
- NIM harness offline tests: `pnpm bench:nim:test` — verified, 20 passed, no network.
- CI: `.github/workflows/ci.yml` (windows-latest) runs format check, lint, typecheck, vitest, vite build, cargo fmt check, clippy, cargo test, cargo build.

Module map (actual):

```text
index.html, src/main.tsx, src/App.tsx     one Vite entry, role switch by #edge/#peek/#panel/#pinned
src/windows/                              EdgeWindow, PeekWindow, PanelWindow, PinnedWindow
src/modules/                              Now, Tasks, Timer, GardenModule, Progress, Ask, SettingsView
src/components/                           Plant, Contribution, Ring, Icon
src/lib/bridge.ts                         single IPC boundary; browser preview backend when not in Tauri
src/lib/preview.ts                        in-memory demo backend (native:false, nothing saved)
src/hooks/useSnapshot.ts                  snapshot fetch + foci://changed listener
src/styles/tokens.css, base.css           glass tokens, light/dark, reduced motion
src-tauri/src/core/                       task, session, garden, stats, focus (state machine), error
src-tauri/src/persistence/                SQLite open + versioned migrations + seed
src-tauri/src/services/                   tasks, sessions, reminders, stats, garden, settings, layout, activity
src-tauri/src/platform/windows.rs         GetCursorPos polling, WS_EX_NOACTIVATE overlays, foreground-process + idle sampling
src-tauri/src/ai/                         provider trait (mock + honest unavailable remote), tool allowlist
src-tauri/src/commands.rs                 typed IPC surface + window control
src-tauri/src/lib.rs                      window roles, tray, shortcut, reminder tick, recovery
scripts/bench-nim.ts                      zero-dependency NIM harness
```

## Current handoff

- Phase: Phases 1–6 landed; packaging and CI in place. Screen Q&A/Continuity (phase 7) not started.
- Completed: Vite/React renderer with the three-level edge interface plus pinned overlay; Rust core (tasks incl. rename, sessions with durable timestamps and restart recovery, reminders with duplicate suppression, stats, garden ledger, settings, widget layout); SQLite migrations with tests; typed IPC; window roles, tray, global shortcut, notification tick, Windows no-activate adapter; opt-in foreground-process + idle observation with user-declared exclusions and session-scoped correction; AI provider seam with allowlisted tools and offline intents; NIM harness with offline tests and live measurements; prettier/eslint/cargo fmt/clippy gates, CI workflow, MSI + NSIS bundles.
- Verified: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` (exit 0); `pnpm test` 6 passed; `cargo test` 65 passed; clippy and rustfmt clean; `pnpm app:dev` and the release binary both launch with a `foci` window; foreground probe reads a real process; `pnpm app:build` produces both installers.
- Blockers / unverified: native overlay behavior on Windows (click-through, no-activation focus, multi-monitor, DPI, fullscreen, lock/sleep) has **not** been observed by a human; installer install/uninstall untested; remote AI transport deliberately unwired; screen Q&A/Continuity absent; NIM full protocol and blind review pending; animations/contrast not reviewed visually.
- Next 3 actions:
  1. Sit at the machine and run `pnpm app:dev`: verify edge reveal, pointer hysteresis, focus retention, click-through, multi-display, 100–200% DPI, fullscreen apps, lock/unlock and sleep/resume; record evidence in `WORKLOG.md`.
  2. Install the NSIS bundle on a clean profile and verify upgrade/uninstall and DB location.
  3. Either wire a BYOK OpenAI-compatible transport behind the provider seam (with disclosure + confirmation) or scope screen Q&A/Continuity; then run the NIM full protocol (2 warm-ups / 5 reps) before choosing a model.
