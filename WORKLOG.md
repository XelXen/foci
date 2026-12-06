# foci Work Log

## 2026-12-05 — Initial product/engineering handoff

- Authored `PLAN.md` with product thesis, three-level edge interaction, pinned compact overlay, glass visual system, focus engine, plant/economy rules, AI tool policy, privacy requirements, Windows-first architecture, test strategy, phases, and NIM benchmark protocol.
- Authored `PROMPT.md` as the primary end-to-end build instruction for a coding agent.
- Authored starter `AGENTS.md` with durable project invariants and handoff state.
- No application code has been inspected or changed yet.
- No live NVIDIA NIM benchmark has been run. A valid `NVIDIA_API_KEY` and a real benchmark run are required for actual speed/quality measurements.
- Next: inspect the target repository and machine; verify current Tauri/native APIs; scaffold/adapt app and begin Phase 1.

## 2026-12-05 — Build session: scaffold + NIM harness (in progress)

**Recon (verified by commands, this session)**
- `node -v` → v24.3.0; `npm -v` → 11.17.0; `pnpm -v` → 11.5.1; `cargo -V` / `rustc -V` → 1.96.1; `python` not installed; OS `Microsoft Windows 11 Pro` 10.0.26300 x64; WebView2 runtime 158.0.4370.x present.
- `cargo tauri` is not installed; Tauri CLI must come from `@tauri-apps/cli`.
- The repository contained only `AGENTS.md`, `PLAN.md`, `PROMPT.md`, `WORKLOG.md`. No prior application code to preserve.
- `git init -q` succeeded; `git status --porcelain` shows every project file untracked. No commits made yet.
- Dependency versions resolved with `npm view`: react/react-dom 19.3.1, vite 8.4.1, @vitejs/plugin-react 6.3.1, typescript 5.9.3 (pinned over the 7.x line), @tauri-apps/api 2.13.0, @tauri-apps/cli 2.13.0, vitest 5.1.2.

**What exists in the tree now**
- `package.json`: pinned dependencies, `packageManager: pnpm@11.5.1`, `engines.node >=22`, scripts `dev`, `build`, `preview`, `typecheck`, `test`, `tauri`, `app:dev`, `app:build`, `bench:nim`, `bench:nim:test`.
- `scripts/bench-nim.ts`: zero-dependency NVIDIA NIM benchmark harness (streaming SSE TTFT, bounded backoff/retry, strict JSON and tool-call evaluation, JSON/CSV/Markdown output). Key is read from `NVIDIA_API_KEY` or root `.env` and never printed.
- `scripts/bench-nim.test.ts`: offline harness tests (SSE chunk reassembly, retries, malformed payloads, scoring, CSV).
- `tests/fixtures/nim-benchmark/cases.json` + `tests/fixtures/nim-benchmark/vision/synthetic-ui.png`: versioned synthetic suite; no personal screenshots.
- `.gitignore`: `node_modules/`, `dist/`, `target/`, `.env`, `*.local`. `git check-ignore -v .env` → `.gitignore:4:.env` (key stays untracked). Root `.env` exists locally with the operator-supplied NVIDIA key and must never be committed; when Vite config lands it must not expose the key to the renderer (only `VITE_`-prefixed vars are exposed by default).
- `docs/benchmarks/README.md`: location for the scorecard; no measured results written yet.
- `AGENTS.md` commands/module map and handoff, and the milestone table above, updated from the real tree.

**Not yet implemented**
- No `src/` React tree, no `src-tauri/` Rust/Tauri crate, no `tsconfig.json`, `vite.config.ts`, `index.html`, `pnpm-lock.yaml`, `README.md`, or `node_modules/`.
- Therefore no edge/peek/panel/pinned overlay, no SQLite schema or migrations, no focus engine, garden, statistics, or AI provider/tool registry code.

**Commands run vs. results**
- Run in this session: the version probes, `npm view` lookups, and `git init` listed above.
- **No evidence recorded** for `pnpm install`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `cargo test`, `pnpm app:dev`, or `pnpm bench:nim`. Do not treat any of them as passing until the primary agent runs them and records the exit status.
- `node_modules/` and `pnpm-lock.yaml` were absent, so no dependency was installed.

**Blockers**
- App scaffold (frontend + Tauri/Rust) is the critical path; nothing can be typechecked, tested, or packaged before it lands.
- Live NIM measurements not recorded. The operator supplied an `NVIDIA_API_KEY`; it must stay in a git-ignored `.env` or the process environment, never in source, the renderer, SQLite, or logs. Free NIM endpoints remain prototyping-only per `PLAN.md` §7.7.
- Native overlay behavior (click-through, no-activation, edge hit zone, DPI, multi-monitor, fullscreen, sleep/resume) is unverified on-device; no Windows manual test has been performed.
- Packaging/signing/installer: not started.
- Format and lint tooling: not configured.

## 2026-12-05 — First application vertical slice

### Commands run and actual results

- `pnpm install` — exit 0, lockfile generated (React 19.3.1, Vite 8.4.1, TS 5.9.3, @tauri-apps/api 2.13.0).
- `pnpm typecheck` — exit 0.
- `pnpm build` — exit 0, 47 modules transformed, `dist/` written.
- `pnpm test` (`vitest run`) — passes; covers clock/minute formatting and focus tone/label mapping.
- `cd src-tauri && cargo test --lib` — `test result: ok. 55 passed; 0 failed`.
- `cd src-tauri && cargo build` — exit 0 (debug binary).
- `node scripts/bench-nim.test.ts` — `pass 20; fail 0` (no network).
- `pnpm dev` — Vite served `http://127.0.0.1:5183` with HTTP 200.
- Live NIM calls — real measurements exist under `docs/benchmarks/`; see the scorecards for model availability and p50/p95.

### What landed

- Tauri 2 shell with four window roles (edge, peek, panel, pinned), tray menu, `Ctrl+Shift+F` panel shortcut, reminder tick every 20 s, restart recovery of overdue countdowns.
- Windows adapter: global pointer polling via `GetCursorPos`, hysteresis + 520 ms leave grace, `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW` on the edge/peek/pinned overlays, click-through edge window.
- Rust core and services: SQLite migrations + seed, tasks with ordering, sessions with persisted timestamps (pause/resume/extend/finish/abandon, credit capped at declared duration), reminders with single-claim delivery, daily stats + contribution windows, garden growth from an append-only ledger with vitality decay/recovery, validated settings, widget layout registry.
- Deterministic focus classifier: idle input is never drift; only a user-declared excluded app plus sustained use reaches amber/red; observation off reports unknown confidence.
- Renderer: glass panel with Now/Tasks/Timers/Garden/Progress/Ask modules, icon-only peek with timer ring, pinned compact timer, settings with export and two-step delete, and a clearly labelled browser preview backend (`native:false`).
- AI: provider trait with a deterministic mock and an honest "unavailable" remote provider; strict tool allowlist (`create_task`, `complete_task`, `start_focus_session`, `finish_focus_session`, read tools) with confirmation required for writes; offline intents for "25" and "task …".

### Blockers and unverified items

- Native overlay behavior has not been exercised on-device: click-through, focus retention, multi-monitor, DPI scaling, fullscreen apps, lock/unlock and sleep/resume all remain manual checks.
- `pnpm app:build` (WiX/NSIS packaging) has not been run.
- Foreground-window metadata is not collected; the settings toggle is disabled and says so.
- Remote AI transport is intentionally not wired (no fake answers), and screen Q&A/Continuity are not implemented.
- No format/lint tooling yet; no visual/contrast review of the glass surfaces has been performed.

---

## 2026-12-06 — hardening pass: activity metadata, tooling, native run, packaging

### What changed

- **Opt-in foreground-app observation** implemented end to end, behind the existing
  `observation_enabled` setting (default off):
  - `platform/windows.rs` reads the foreground process image name via
    `GetForegroundWindow` + `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` +
    `QueryFullProcessImageNameW`, and idle time via `GetLastInputInfo`. Window titles are
    read only when the separate `foreground_titles` toggle is on; they are never persisted.
  - `services/activity.rs` samples every 5 s into an in-memory accumulator. A declared
    off-task app accumulates consecutive seconds; any other app resets to zero. `foci.exe`
    itself is ignored. Sampling stops completely when observation is off.
  - `commands::focus_allow_current` + now-module "That's my work" implements user
    correction: the current process joins a session-scoped allowlist that overrides an
    exclusion, and is cleared on session start/finish/abandon.
  - Settings gained `excluded_apps` (validated, ≤20 entries, ≤60 chars each, safe charset)
    and `foreground_titles`, both editable in the panel; the previously disabled toggle is
    live and states exactly what is sampled.
- **Task rename** wired through service → command → IPC → UI (inline edit, Enter/Escape,
  blur commit), closing the missing "edit task" half of the task requirement.
- **Formatting/linting**: `prettier` + `eslint` (flat config, typescript-eslint) for the
  renderer; `cargo fmt` + `cargo clippy -D warnings` for Rust. Dead helpers removed, and
  `stage_for`/`ledger_total` are now used by production code instead of tests only.
- **CI**: `.github/workflows/ci.yml` on `windows-latest` — format check, lint, typecheck,
  vitest, vite build, cargo fmt check, clippy, cargo test, cargo build.

### Commands run and actual results

| Command | Result |
|---|---|
| `pnpm typecheck` | exit 0 |
| `pnpm lint` (eslint 10.16.0) | exit 0, no findings |
| `pnpm format:check` | exit 0 |
| `pnpm test` | 6 passed (1 file) |
| `pnpm build` | exit 0 via `app:build` |
| `cd src-tauri && cargo test --lib` | **65 passed, 0 failed** |
| `cargo test --lib -- --ignored` | foreground probe passed against the real desktop (1 passed) |
| `cargo clippy --all-targets -- -D warnings` | exit 0 |
| `cargo fmt --all -- --check` | exit 0 |
| `pnpm app:dev` | launched; `foci.exe` running, `MainWindowTitle = foci`, DB created at `%APPDATA%\app.foci.desktop\foci.db` |
| `pnpm app:build` | release compile 1m32s; produced `foci_0.1.0_x64_en-US.msi` (4.37 MiB) and `foci_0.1.0_x64-setup.exe` (3.02 MiB) |
| `target/release/foci.exe` | launched standalone, window title `foci`, empty stderr |

### Verified on-device (limited)

- The dev build and the release build both start, create windows, run migrations and keep
  running.
- The Win32 foreground-process reader returns a real process name on this interactive
  desktop (ignored probe, run deliberately).

### Still manual / unverified

- Click-through, no-activation focus retention, multi-monitor placement, DPI scaling,
  fullscreen coexistence, lock/unlock and sleep/resume have **not** been observed by a
  human at the machine. Launching the app is not evidence for these.
- The installer was built but not installed; install/uninstall behaviour is unverified.
- Remote AI transport remains deliberately unwired (offline intents + honest disclosure).
  Screen Q&A and Continuity are not implemented.
- NIM benchmark still uses the smoke protocol (1 warm-up / 2 measured); the full protocol
  (2 warm-ups / 5 reps) and blind human quality review were not run.
