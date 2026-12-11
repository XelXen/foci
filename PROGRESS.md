# PROGRESS

## Handoff (latest session on top)

### 2026-12-10, session 1 (continued): phases 1–5 on Windows
- **State:** a working Windows app. Sensing → classifier → drift engine → glow, pill and panel; sessions, breaks, alarms, parking lot, ledger, heatmap; AI judge and summaries (optional); the tree, Forest and garden; settings, onboarding, export/delete; NSIS + MSI bundles. `just verify`, `just e2e` and `just perf` are green locally.
- **Commits:** the GPG-signed commit of the spikes was waiting on the pinentry passphrase dialog. Everything after it is uncommitted in the working tree until the owner enters the passphrase (see Needs human).
- **Not done (honest):** Ask widget with tool calls and the AI widget composer (Phase 3 tool-call gate); per-widget visual baselines; real-app E2E via tauri-driver (push → pill → panel); adaptive ink from a wallpaper luminance sample (ADR 0002); moving UIA URL reads to a worker (ADR 0004); macOS (deferred by the owner).
- **Next command:** `just verify && just e2e`, then pick from "Now".

## Now
- [ ] Ask widget: chat with tools (start session, park thought, add alarm) + tool-call suite ≥ 90% in modelbench
- [ ] Widget visual baselines (panel states: idle, focus, break, overtime, garden) in Playwright
- [ ] tauri-driver E2E on the real app
- [ ] Adaptive ink (luminance sample ≤ 1 Hz) for light wallpapers
- [ ] UIA URL reads on a worker thread (ADR 0004 follow-up)

## Phase checklist
### Phase 0: Foundations & spikes  [gate: ☐ local only: needs a Windows CI run]
- [x] scaffold + justfile + CI workflow (not run: nothing pushed)
- [x] tauri-specta codegen + mock bridge (`just bindings-check` compares regenerated output to the working copy)
- [x] Spike: glass → ADR 0002 (CSS smoked glass; DWM materials go opaque on non-activating windows)
- [x] Spike: edge push → ADR 0003 (Raw Input deltas + dwell fallback; synthetic run reveals in 148 ms)
- [x] Spike: sensing → ADR 0004
- [x] Spike: NIM → ADR 0005 (terms check still open)
### Phase 1: Core loop  [gate: ☑ locally]
- [x] drift engine, sessions, flow extension, corrections (26 YAML scenarios + 6 proptests)
- [x] classifier pipeline (rules → cache → priors+intent → judge)
- [x] runtime wiring: sensor → classifier → engine → glow/state events; SQLite persistence
- [x] tray, hotkeys (best effort: a taken hotkey is skipped), quiet mode in presentations/fullscreen, capture exclusion
- [x] idle budget on release: 129 MB, 0.54% CPU (ADR 0006)
### Phase 2: Pill & panel  [gate: ☐ E2E is mock-bridge only; no per-widget baselines]
- [x] pill: reveal/retract, hit-test click-through, proximity fade when pinned, variants (timer, goal, alarm, task)
- [x] panel: Now (+ one-tap correction), Today + 20-week grid, Tree, Ledger (with summaries), Alarms, Parking lot, Settings, Onboarding
- [x] 8 Playwright flows (`just e2e`)
### Phase 3: AI layer  [gate: ☐ judge ≥ 92% ✓ (97%); no tool-call suite yet]
- [x] foci-ai: OpenAI-compatible router, token bucket, circuit breaker, 404/empty-content fallthrough, VCR tests
- [x] judge in the app (deduped, newest-only queue), summaries with deterministic fallback, keys in Credential Manager, local-only strips titles/domains
- [x] modelbench `judge` with 30 fixtures → bench/REPORT.md; routing laguna → bolt
- [ ] Ask widget + tools, composer
### Phase 4: Tree & garden  [gate: ☑]
- [x] deterministic generator + life (stages, vitality, wilting, death after 7 low days, 14-day grace), snapshot hashes
- [x] canvas renderer (unfurl, droop, desaturation, species, cosmetics), Forest, Dew/Rain, break-only garden
- [x] property test: purchases and Rain never change growth
### Phase 5: Polish & ship  [gate: ☐ Windows 10 untested, no CI run, unsigned]
- [x] onboarding, settings, export/delete, autostart, NSIS + MSI, docs/RELEASE.md, showcase screenshots
- [ ] updater + signing (ADR 0007: needs owner keys)

## Evidence log
- 2026-12-10 `just verify` green: fmt, clippy -D warnings, bindings check, eslint, tsc, cargo test (core 38 unit + 6 invariants + 26 scenarios + 2 economy properties; ai 14; store 8; desktop 7), vitest (ui 16, modelbench 12), Playwright gallery.
- 2026-12-10 `just e2e`: 8/8 flows (session, correction, parking lot, alarms, garden open/closed, settings, keyboard/labels).
- 2026-12-10 `just perf` (release): 268 MB / 12.9% → 129 MB / 0.54% after ADR 0006.
- 2026-12-10 `just bench`: laguna-xs-2.1 97% (p50 256 ms), bolt-e4b 90% (p50 343 ms); reasoning models 0% valid.
- 2026-12-10 real app (debug): panel renders against the live runtime; sensing shows the foreground app; capture exclusion active (screenshots need `FOCI_ALLOW_CAPTURE=1` in debug).
- 2026-12-10 `pnpm tauri build`: foci_0.1.0_x64-setup.exe 3.4 MiB, foci_0.1.0_x64_en-US.msi 5.9 MiB.

### Visual critique log
- Glow v0 → v1: see gallery-glow.png (Gaussian falloff, higher floor opacity). Light-backdrop washout remains (adaptive ink).
- Panel v1 (panel-session.png): calm, monochrome, numerals carry the hierarchy. Heatmap toned down to white ink (green is reserved for state).
- Tree v1 → v2 (trees.png): v1 was one segment per day (sparse, columnar), trunk too thick. v2 grows up to 6 shoots/day, weaker phototropism on side branches, pipe-model exponent 0.42 with a width cap. Reads as a tree; wilting saplings go grey as intended.

## Needs human
- [ ] **Enter the GPG passphrase** in the pinentry dialog so the pending signed commit completes; then the remaining work can be committed (signing is never bypassed).
- [ ] Rotate the NVIDIA key that was pasted in chat (build.nvidia.com).
- [ ] Commit 1dc1b04 (local, unpushed) contains the NIM **account id** inside error text in bench/results; the files are now redacted, but the old commit still has it. Decide whether to rewrite that commit before pushing.
- [ ] NVIDIA API terms for shipping NIM as a default (ADR 0005).
- [ ] Design reference images → `docs/design/references/`; real wallpaper backdrops → `docs/design/backdrops/`.
- [ ] Code-signing certificate and updater keys (ADR 0007).
- [ ] Precision-touchpad laptop for the edge push; a Windows 10 22H2 machine.
- [ ] A GitHub remote to run CI.
