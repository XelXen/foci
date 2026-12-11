# PROGRESS

## Handoff (latest session on top)

### 2026-12-10, session 1: fresh start, Phase 0 foundations
- **State:** the previous build was removed from the working tree by the owner. This is a clean rebuild on branch `rebuild/phase-0` from the new PROMPT.md/PLAN.md. `just verify` is green locally.
- **Done:** Cargo workspace (5 crates + desktop app), pnpm workspace (ui, modelbench), justfile, tauri-specta codegen + mock bridge, glow v0 (OKLCH color, flinch/bloom state machine, CSS-only motion) with a 21-cell visual baseline, Spike 3 (sensing) with measurements, Spike 4 (NIM smoke) live, CI workflow.
- **Half-done:** CI is written but not yet run on GitHub (nothing pushed). Glow tuning is v0.
- **Next command:** `just verify`, then start **Spike 1 (glass)**: build a pill-shaped and panel-shaped window with DWM Acrylic/Mica via `window-vibrancy` + `DWMWA_WINDOW_CORNER_PREFERENCE`/`SetWindowRgn`, screenshot on light/dark/busy wallpapers, measure GPU → ADR 0002.
- **Then:** Spike 2 (edge push via Raw Input, pure detector in foci-shell + probe), the ADR 0004 URL-worker follow-up, perf fixes (lazy pill/panel webviews, breathing animation cost), NIM terms → ADR 0005.
- **Open questions for the human:** see "Needs human".

## Now
- [ ] Spike 1: glass A (DWM) vs B (compositor): shapes, artifacts, GPU at rest → ADR 0002
- [ ] Spike 2: edge push (Raw Input deltas, dwell fallback, multi-monitor) → ADR 0003

## Phase checklist
### Phase 0: Foundations & spikes  [gate: ☐]
- [x] scaffold + justfile (CI written; first GitHub run pending)
- [x] tauri-specta codegen + mock bridge (`just bindings-check` guards drift)
- [ ] Spike: glass (ADR 0002, screenshots, GPU numbers)
- [ ] Spike: edge push (ADR 0003)
- [x] Spike: sensing (ADR 0004): Chrome + Edge measured; Firefox untested (not installed)
- [x] Spike: NIM smoke (ADR 0005): models listed, judge calls, TTFT measured; terms check pending
### Phase 1: Core loop  [gate: ☐]
### Phase 2: Pill & panel  [gate: ☐]
### Phase 3: AI layer & benchmark  [gate: ☐]
### Phase 4: Tree & garden  [gate: ☐]
### Phase 5: macOS, polish, ship  [gate: ☐] (macOS deferred by the owner, 2026-12-10)

## Evidence log
- 2026-12-10 `just verify`: green (cargo fmt/clippy -D warnings, bindings check, eslint, tsc ui+modelbench, cargo test 9, vitest ui 9 + modelbench 7, Playwright 21 glow baselines).
- 2026-12-10 Spike 3: hook latency p50 0 ms, resolve p50 0.10 ms, UIA URL p50 32 / p95 199 ms. Details in docs/adr/0004-sensing.md.
- 2026-12-10 Spike 4: catalog 33 models; nemotron-3.5-bolt-e4b and laguna-xs-2.1 reach TTFT < 200 ms with 3/3 valid JSON. Details in docs/adr/0005-nim.md.
- 2026-12-10 First real run (debug): glow visible and transparent at the right edge. RAM 235 MB private (9 processes), idle CPU 6.5% of one core. **Both over budget**; see ADR 0001 for hypotheses.

### Visual critique log
- Glow v0 → v1 (docs/design/screenshots/gallery-glow.png): v0 was nearly invisible at D=0 on dark/busy backdrops, and the high-D ellipse had a lens-like edge. Changed to a Gaussian 9-stop falloff, blur 10→6 px, opacity 0.16–0.75 → 0.26–0.82. v1 reads as light and the D=0 green is perceptible. Still off: on the light backdrop the glow washes out (consider a multiply/darker-ink variant on light backdrops via adaptive tint); the backdrops are procedural stand-ins.

## Needs human
- [x] NVIDIA_API_KEY in .env (2026-12-10). It was pasted in chat; consider rotating it at build.nvidia.com once convenient.
- [ ] Design reference images → `docs/design/references/` (PROMPT.md §7 expects them; not found in the repo).
- [ ] Real wallpaper/screenshot backdrops for the gallery (light photo, dark photo, busy UI) → `docs/design/backdrops/`.
- [ ] Code-signing certificates (Windows Authenticode; Apple later).
- [ ] Precision-touchpad laptop for the edge-push spike.
- [ ] A GitHub remote/push to run CI (nothing has been pushed).
