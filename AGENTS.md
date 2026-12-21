# AGENTS.md: foci

> Living memory for AI agents working on this repo. Update it in the same commit as the change it describes.
> Keep it under ~400 lines. Move detail into docs/ and link to it.

## What foci is (5 lines max)
A Windows-first Tauri 2 desktop focus companion. A soft **glow** on the right screen edge shows drift state (green → red).
Pushing the mouse against the edge reveals a textless glass **pill**; clicking it opens a glass **panel** with four tabs (Home, Deep, Plan, Stats).
It never blocks anything: drift is *felt*, and returning is *rewarded*. **The Deep** is the game (ADR 0008): every finished block hatches a creature, focus hours take you deeper, and the tank breeds and evolves by genome: families compete, hunters can evolve, and a chronicle tells each block's story (ADR 0009).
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
| `crates/foci-core` | Pure domain: drift engine, sessions, classifier, The Deep (hatching, genes, quests), tree, economy | `Engine`, `Tracker`, `Classifier`, `reef::{hatch,level_of}`, `reef::life::live`, `reef::chronicle::narrate`, `reef::quests::{daily,achievements}`, `economy::{earn,can_buy}` | unit, proptest, YAML scenarios (`tests/scenarios`) |
| `crates/foci-sense` | OS observation behind `Sensor` | `WindowsSensor`, `MockSensor`; `examples/sense_probe.rs` | unit; probe |
| `crates/foci-shell` | Win32 helpers: edge push detector + Raw Input, capture exclusion, quiet mode | `EdgePush`, `win_input::listen`, `win::*` | unit; `examples/edge_probe.rs` |
| `crates/foci-store` | SQLite (WAL, versioned migrations, `application_id` guard) | `Store` | unit |
| `crates/foci-ai` | OpenAI-compatible router: rate limit, breaker, fallthrough; judge/summary prompts | `Router`, `Transport`, `Vcr`, `parse_verdict` | unit + VCR; `examples/judge_live.rs` |
| `apps/desktop/src-tauri` | Wiring: runtime (single source of truth), commands, shell (windows), services (threads), AI worker, garden, tray | `runtime.rs`, `day_parts.rs`, `commands.rs`, `commands_deep.rs`, `deep.rs`, `deep_life.rs`, `shell.rs`, `services.rs`, `ai_service.rs`, `logging.rs`, `garden.rs` | unit (runtime, day parts, deep, garden, config, AI retry, log rotation) |
| `ui/` | Vite entries per window: glow, pill, panel (+ dev, gallery, spike, morph in dev only) | `bridge/` (generated + mock, `mockDeep.ts`), `design/system.css` + `components/ui.tsx` (foci 2 design system), `screens/` (Home, Deep with `Life.tsx`, Plan, Stats), `deep/` (tank renderer and sim), `widgets/` (Settings, Onboarding with its `tour/` dive, Ask) | Vitest, Playwright (gallery + `screens.spec` baselines, `panel.spec` E2E, `showcase.spec`) |
| `config/` | Tunables | `glow.json`, `focus.toml`, `reef.toml` (zones, species, decor, odds), `tree.toml`, `economy.toml`, `model-routing.json` | read by tests on both sides |
| `tools/modelbench` | NIM smoke + judge benchmark | `smoke.ts`, `bench.ts` → `bench/REPORT.md` | Vitest |
| `scripts/perf.ps1` | Idle budget harness for the release exe (`target/release/foci.exe`) | `just perf` | – |
| `ui/tests/app` | Real-app E2E over WebView2 DevTools (`FOCI_DATA_DIR` temp store) | `just e2e-app` | Playwright |
| `ui/src/design/glowPaint.ts` | The glow's per-pixel, dithered light (rim, body, haze, hue flow) | `paintGlow`, `alongMask` | Vitest |

## How to work here
- Setup: Rust 1.96.1 (pinned in `rust-toolchain.toml`), Node ≥ 22, pnpm 11, `cargo install just`. Then `just setup`.
- `just verify` (fmt, clippy -D warnings, bindings check, eslint, tsc, cargo test, vitest, Playwright visual). Must be green before every commit.
- Website (`site/`, static, deployed by `pages.yml` on push to main): after changing `ui/src/deep` or `config/reef.toml`, run `node scripts/build-site.mjs` (rebuilds `site/deep.js`, the tank renderer and catalog) and `node scripts/render-og.mjs` (thumbnails from `assets/brand/og.html`). Commit the outputs. Preview: the `site` entry in `.claude/launch.json` (port 4173).
- `just e2e` (panel flows, mock bridge), `just bench-ask` (tool-call suite), `just perf` (release idle budget), `just bench [models]` (judge benchmark, needs the key), `just showcase` (docs screenshots).
- `just dev`: real app (debug). `FOCI_DEV=1` adds the dev player window; `FOCI_LOG=debug` for logs; `FOCI_ALLOW_CAPTURE=1` (debug only) lets screenshots see our windows.
- Tree fixtures for UI previews come from Rust: `cargo run -p foci-core --example tree_fixtures`.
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
- No rAF loops and no infinite CSS animations (they keep the compositor at 60 fps: ADR 0006). Breathing is a 2 Hz JS tick. One exception (ADR 0008): the tank's canvas loop and the ready egg's wobble run only while the panel is visible (and the tank only on the Deep tab); reduced motion freezes them.
- Every webview uses the same `BROWSER_ARGS` (unit-tested against tauri.conf.json).
- The economy never feeds growth (`tests/economy.rs`); pearls buy decor only and never change odds or depth (`deep.rs` tests). Shop actions are refused during focus.
- A day counts only the focus that happened on it: a session that runs past midnight is filed in one part per day (`day_parts.rs`), so no day's total, goal, streak or quests include another day's minutes.
- UI is built from the foci 2 primitives (`design/system.css`, `components/ui.tsx`): spacing, type, radii and colours come from its tokens, icons from lucide.
- The name as a logo is a drawing, never typed: `Lockup` and `Word` in `ui/src/components/Brand.tsx`, `assets/brand/logo.svg`, `#logo` and `#word` in `site/index.html`. Space Grotesk at -4%; the f is exactly as tall as the mark and level with it. Inside a sentence or a button, "foci" stays plain text.
- Local-only mode with a remote endpoint: the judge sees the app name only.
- Secrets only in `.env` (gitignored) / OS keychain. Never log keys or full window titles.

## Conventions
- Files < 300 lines (hard cap 500), one responsibility each. Conventional Commits.
- Rust: workspace lints deny clippy::all; no `unwrap()` outside tests; errors logged once at `info` for fallbacks.
- TS: strict + `noUncheckedIndexedAccess`; UI talks to Rust only via `ui/src/bridge` (`getBridge()`).
- Tunables in `config/*.json|toml`, imported by both sides.

## Current state
- Public repo XelXen/foci; CI (`ci.yml`) green on Windows/Linux/macOS; tag `v*` → `release.yml` publishes installers.
- Phases 1 and 4 gates met locally; 0, 2, 3, 5 partially (see PROGRESS.md for what is missing).
- Glass: CSS frosted glass, 92–95% dense (ADR 0002). Glow: dithered canvas, flows by translate; glow ↔ pill liquid morph (ADR 0002 pass 2). Perf: ADR 0006. Updates/signing: none yet (ADR 0007); Settings → About → Latest version opens the release page, and foci never checks for updates itself.
- Model routing: judge = laguna-xs-2.1 → nemotron-3.5-bolt-e4b (bench/REPORT.md); assistant (Ask) = bolt-e4b → laguna (bench/REPORT-ask.md). AI is off by default.
- Ask prompt lives in `crates/foci-ai/src/ask.rs` and `tools/modelbench/src/ask.ts`; a test fails if they differ.

## Gotchas & lessons (append-only, dated)
- 2026-12-10: tauri-specta maps `f32` to `number | null` (NaN/∞ serialize as null) → UI reads drift via `driftOf()` which treats null as 0.
- 2026-12-10: windows 0.61 `IUIAutomation::CreatePropertyCondition` needs feature `Win32_System_Ole` in addition to Com + Variant.
- 2026-12-10: typescript-eslint 8.75 supports TS < 6.1 → TypeScript pinned to ~6.0 (TS 7 is out but unsupported by the linter).
- 2026-12-10: pnpm 11 blocks dependency build scripts; esbuild is allowed in `pnpm-workspace.yaml` (`allowBuilds`).
- 2026-12-10: NIM `/v1/models` lists models that 404 on chat (`Function ... Not found`). Discovery must treat 404 as "unavailable", not fatal.
- 2026-12-10: NIM reasoning models put text in `reasoning_content` and can return empty `content` within a small `max_tokens`. Judge candidates must be non-reasoning (or reasoning disabled).
- 2026-12-10: Chrome/Edge UIA: first address-bar lookup per window ~130–300 ms (accessibility tree built lazily), cached reads ~1–30 ms.

- 2026-12-10: an infinite CSS animation (even `steps()`) costs ~7% of a core in WebView2's GPU process; drive slow ambient motion from a 2 Hz timer instead.
- 2026-12-10: specta exports `f64` as `number | null`; annotate always-finite fields with `#[specta(type = specta_typescript::Number)]`. `i64` is refused outright.
- 2026-12-10: `.glass { position: relative }` silently overrode absolutely positioned pill/panel; component selectors are `.pill.glass` / `.panel.glass`.
- 2026-12-10: the native window can be shown before its webview subscribes to events; `useSurface` reads `isVisible()` on mount.
- 2026-12-10: Vite 8 refuses a second dev server for the same project (Playwright's webServer fails while `just dev`/a preview runs).
- 2026-12-10: global hotkeys can already be owned by another app; registration is per-key and best effort.
- 2026-12-10: an older foci build left `foci.db` with a different schema in app data; the store now uses `foci-data.db` and refuses databases without our `application_id`.
- 2026-12-10: reqwest's default TLS (aws-lc-rs) needs cmake/nasm on Windows; foci-ai uses native-tls (SChannel).

- 2026-12-11: long CSS transitions on values that update every engine tick never finish; in software compositing that is a 60 fps re-raster (up to 1.9 cores). Ease in the 2 Hz tick and write compositor-only properties.
- 2026-12-11: CSS gradients band over dark screens (8-bit after blend); paint and dither in a canvas instead. Keep repaints to colour changes; animate by transform.
- 2026-12-11: a React `key` used to restart a CSS animation remounts the element: anything holding the old DOM node (a canvas painter) must follow the new one.
- 2026-12-11: config windows' webviews can call commands before state is managed; UI reads with `retry()` after subscribing.
- 2026-12-11: `input.field` outranks `.setting__num`; component overrides need matching specificity (`input.field.setting__num`).
- 2026-12-11: `import.meta.dirname` is undefined in Playwright's config loader; resolve paths from `process.cwd()`.
- 2026-12-11: `FOCI_DATA_DIR` points the app at a throwaway store (E2E, perf experiments); `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` must keep our flags when adding `--remote-debugging-port`.
- 2026-12-11: a handoff between two surfaces reads as two phases unless the outgoing one ends in the incoming one's shape, place and colour, and they overlap in time. Avoid overshoot on the second half.
- 2026-12-11: WebView2 ignored `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` on the GitHub runner (it worked locally). The real-app E2E now asks the app for the DevTools port with `FOCI_DEVTOOLS_PORT`, honoured only with `FOCI_DATA_DIR` (test mode), and the app adds it to every window's shared browser args.

- 2026-12-13: substring matching on domains found `x.com` inside `netflix.com`/`dropbox.com`; domain priors match whole labels. See docs/PONYTAIL-AUDIT.md.

## Decision index
- 0001 Stack: Tauri 2 + React 19 + TS + Vite.
- 0002 Glass: CSS smoked glass behind `glass_backend`.
- 0003 Edge push: Raw Input deltas + dwell fallback.
- 0004 Sensing: WinEvent hooks + UIA URL reads on Windows (accepted with one follow-up).
- 0005 NIM: dev/bench; BYOK/local/no-AI for users; benchmark + routing (terms check pending).
- 0006 Idle performance: no infinite CSS animations, process-per-site, software compositing.
- 0007 Updates/signing: unsigned, no updater in 0.1.

## Needs human
- [x] NVIDIA_API_KEY in .env (provided 2026-12-10)
- [ ] Design reference images → `docs/design/references/` (not in the repo; PROMPT.md §7)
- [ ] Code-signing certificates
- [ ] Taste review of showcase/ on real hardware
- [ ] Precision-touchpad validation of the edge push (Spike 2)
- [ ] GPG passphrase for the pending signed commit; key rotation; see PROGRESS.md
