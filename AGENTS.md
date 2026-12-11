# AGENTS.md: foci

> Living memory for AI agents working on this repo. Update it in the same commit as the change it describes.
> Keep it under ~400 lines. Move detail into docs/ and link to it.

## What foci is (5 lines max)
A Windows-first Tauri 2 desktop focus companion. A soft **glow** on the right screen edge shows drift state (green → red).
Pushing the mouse against the edge reveals a textless glass **pill**; clicking it opens a glass **panel** of widgets.
It never blocks anything: drift is *felt*, and returning is *rewarded*. A procedural **tree** grows from real focused time.
Spec: `PLAN.md`. How to work: `PROMPT.md`. Status: `PROGRESS.md`.

## Why it is built this way (principles → architecture, link ADRs)
- Calm performance + deep Win32 access → Tauri 2 + Rust core, React webviews (ADR 0001).
- Testable with simulated time → `foci-core` is pure; `Clock`/`Rng` are injected.
- No hand-written IPC drift → tauri-specta generates `ui/src/bridge/bindings.ts`; `just verify` fails if it is stale.
- Principle 5 "glass, light, ticks" → color only for state, OKLCH interpolation, CSS-only glow (0 fps when static).
- Sensing is event-driven (WinEvent hooks), not polling (ADR 0004).

## Map of the codebase
| Path | Responsibility | Key types / entry points | Tests |
|---|---|---|---|
| `crates/foci-core` | Pure domain (engine lands in Phase 1) | `Clock`, `SimClock`, `Rng`, `SplitMix64`, `GlowState`, `ActivityEvent`, `domain_of` | unit + proptest |
| `crates/foci-sense` | OS observation behind `Sensor` | `WindowsSensor`, `MockSensor`, `Sensed{event,timing}`; `examples/sense_probe.rs` | unit; probe for spikes |
| `crates/foci-shell` | Windows mgmt, edge push, glass, hotkeys, tray (Phase 0 spikes 1–2, Phase 2) | placeholder | – |
| `crates/foci-store` / `foci-ai` | SQLite (Phase 2) / AI providers (Phase 3) | placeholders | – |
| `apps/desktop/src-tauri` | Thin wiring: commands, events, window placement | `specta_builder()`, `commands.rs`, `windows.rs`, `bin/export_bindings.rs` | via `just bindings-check` |
| `ui/` | One Vite entry per window: glow, pill, panel, dev, gallery | `bridge/` (generated + mock), `design/` (tokens, color, glowModel), `components/Glow` | Vitest, Playwright visual |
| `config/` | Tunables (never constants in code) | `glow.json` | read by UI tests |
| `tools/modelbench` | NIM benchmark CLI (TS, Node ≥ 22) | `client.ts` (streaming, TTFT), `ratelimit.ts`, `judge.ts`, `smoke.ts` | Vitest + local mock server |
| `docs/adr`, `docs/design` | Decisions with evidence; tokens; screenshots | | |

## How to work here
- Setup: Rust 1.96.1 (pinned in `rust-toolchain.toml`), Node ≥ 22, pnpm 11, `cargo install just`. Then `just setup`.
- `just verify` (fmt, clippy -D warnings, bindings check, eslint, tsc, cargo test, vitest, Playwright visual). Must be green before every commit.
- `just verify-full` / `just perf` / `just bench` / `just e2e`: stubs that fail loudly until their phase lands.
- `just dev`: real app (debug) + dev player window. `FOCI_NO_DEV=1` skips the dev window. `FOCI_LOG=debug` for logs.
- `just gallery`: every component state in a browser with the mock bridge.
- `just sense-probe 45`: Spike 3 probe; prints events + hook/resolve/URL timings (titles truncated).
- `just nim-smoke [model ...]`: lists the NIM catalog, runs judge calls, writes `bench/results/smoke-*.json`.
- Regenerating IPC bindings: `just bindings` (commit the result).
- Updating visual baselines (only after manual review): `just visual-update`, then open every changed PNG under `ui/tests/__baselines__/` and the overview `docs/design/screenshots/gallery-glow.png`, and critique in PROGRESS.md before committing.

## Invariants (must always hold)
- foci-core is pure (no OS/IO/clock/rng). Time and randomness come in through `Clock`/`Rng`.
- D ∈ [0,1] (NaN → 0 at the boundary, `GlowState::new`); recovery 10× faster than rise; Neutral freezes D.
- No background screenshots; local-only mode never calls cloud.
- Native windows are fixed-size and never moved/resized to animate; all motion is in the webview.
- The glow has no rAF loop; CSS-only animation so a static glow costs 0 fps.
- Secrets only in `.env` (gitignored) / OS keychain. Never log keys or full window titles.

## Conventions
- Files < 300 lines (hard cap 500), one responsibility each. Conventional Commits.
- Rust: workspace lints deny clippy::all; no `unwrap()` outside tests; errors logged once at `info` for fallbacks.
- TS: strict + `noUncheckedIndexedAccess`; UI talks to Rust only via `ui/src/bridge` (`getBridge()`).
- Tunables in `config/*.json|toml`, imported by both sides.

## Current state
- Phase: 0 (foundations & spikes). Gate: not yet green (see PROGRESS.md).
- Glass backend: undecided (Spike 1 pending; ADR 0002).
- Model routing: none yet. Smoke candidates for `judge`: nemotron-3.5-bolt-e4b, laguna-xs-2.1 (bench/results/smoke-*.json, 2026-12-10).

## Gotchas & lessons (append-only, dated)
- 2026-12-10: tauri-specta maps `f32` to `number | null` (NaN/∞ serialize as null) → UI reads drift via `driftOf()` which treats null as 0.
- 2026-12-10: windows 0.61 `IUIAutomation::CreatePropertyCondition` needs feature `Win32_System_Ole` in addition to Com + Variant.
- 2026-12-10: typescript-eslint 8.75 supports TS < 6.1 → TypeScript pinned to ~6.0 (TS 7 is out but unsupported by the linter).
- 2026-12-10: pnpm 11 blocks dependency build scripts; esbuild is allowed in `pnpm-workspace.yaml` (`allowBuilds`).
- 2026-12-10: NIM `/v1/models` lists models that 404 on chat (`Function ... Not found`). Discovery must treat 404 as "unavailable", not fatal.
- 2026-12-10: NIM reasoning models put text in `reasoning_content` and can return empty `content` within a small `max_tokens`. Judge candidates must be non-reasoning (or reasoning disabled).
- 2026-12-10: Chrome/Edge UIA: first address-bar lookup per window ~130–300 ms (accessibility tree built lazily), cached reads ~1–30 ms.

## Decision index
- 0001 Stack: Tauri 2 + React 19 + TS + Vite.
- 0002 Glass: pending (Spike 1).
- 0003 Edge push: pending (Spike 2).
- 0004 Sensing: WinEvent hooks + UIA URL reads on Windows (accepted with one follow-up).
- 0005 NIM smoke + terms: dev/bench only; BYOK/local/no-AI for users (terms check pending).

## Needs human
- [x] NVIDIA_API_KEY in .env (provided 2026-12-10)
- [ ] Design reference images → `docs/design/references/` (not in the repo; PROMPT.md §7)
- [ ] Code-signing certificates
- [ ] Taste review of showcase/ on real hardware
- [ ] Precision-touchpad validation of the edge push (Spike 2)
