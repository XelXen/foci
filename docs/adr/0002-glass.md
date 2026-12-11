# 0002 Glass backend: CSS "smoked glass" (A rejected, B deferred)

- Status: accepted (2026-12-10)

## Context
PLAN.md §1.7 wants translucent glass that takes its color from what is beneath, with capsule (pill) and rounded-panel shapes, and < 2% GPU at rest. Gate: choose A (DWM system backdrop) if shapes render without rectangular artifacts; otherwise B (own compositor) if it meets the GPU budget.

## Options tested (spike: `FOCI_SPIKE=glass:<light|dark|busy> just dev`, `apps/desktop/src-tauri/src/spike.rs`)
1. **A: DWM Acrylic / Mica / Blur** via Tauri 2.13 window effects, shaped with `SetWindowRgn` (rounded region) or DWM corner rounding.
2. **C: CSS only**: transparent WebView2 window; a translucent tinted fill, specular rim (inset shadow), grain and contact shadow drawn in CSS. No OS backdrop.
3. **B: own compositor** (Windows.Graphics.Capture + GPU blur): not built.

## Evidence (Win11, 2560×1600 @150%, screenshots in `docs/design/screenshots/spike-glass/`)
- **Acrylic, Mica and Blur render as opaque grey/black** on foci windows. foci windows are non-activating (`WS_EX_NOACTIVATE`), and Win11 shows the backdrop's inactive fallback colour. Requesting focus on the panel variant did not change it.
- **Regions do not give a capsule**: with `decorations: false` the native window has a minimum width of 132 logical px, so a 44 px pill window becomes 132 px. The round region clips the corners, but the effect fill shows as a rounded rectangle, not a capsule.
- **CSS only** composes cleanly at any shape: transparent outside the shape, anti-aliased edges, rim visible. It has no blur: hard-edged content beneath stays legible through a light fill.
- GPU (rough; machine not idle): DWM 3D averaged 10.1% without spike windows and 11.9% with all six; foci + webviews 7.5% (debug, dev server). The real budget is checked by `just perf` on the chosen backend.

## Decision
Ship **C, "smoked glass"**: a higher-alpha tinted fill (so content beneath reads as soft shapes, not text), a specular rim, 2–3% grain, a soft contact shadow, and **adaptive ink** driven by a scalar luminance sample of the region beneath (8×8 GDI downsample at ≤ 1 Hz while visible; only one number leaves the sampler; nothing is stored). It sits behind config `glass_backend = "css"`, with `"compositor"` reserved for B.

## Consequences
- Principle 5 holds (no opaque surfaces, no hard borders). We lose true frosted blur; we keep shape freedom, zero DWM cost and no capture permission.
- B stays a possible upgrade for "liquid" refraction. It would need Windows.Graphics.Capture of the region beneath with foci excluded (`WDA_EXCLUDEFROMCAPTURE`), and an ADR on the privacy trade-off (PLAN.md §0.6).
- The pill window is ≥ 132 logical px wide; the capsule is drawn inside it, and clicks outside the capsule pass through by hit-testing (PLAN.md §1.6).

## Adaptive ink: implemented (2026-12-11)
- `foci-shell::ink::sample`: GDI `StretchBlt` (HALFTONE) of the strip behind the glow into an 8×8 in-memory bitmap → one mean relative luminance. Pixels are dropped immediately; nothing is logged or stored. Our windows are excluded from capture, so the sample sees what is beneath them.
- `foci-ink` thread: a sample costs 3–8 ms (screen readback through DWM, measured with `ink_probe`), so it samples within 1 s of a window change and otherwise every 5 s (≈0.1% of a core), only while the glow is visible and not in quiet mode; hysteresis (dark ink above 0.60, back below 0.45) so mid-grey does not flicker. Setting **Adapt glow to light backgrounds** (on by default) turns it off entirely.
- Glow: dark ink = same hue, OKLCH lightness × 0.6, chroma × 1.2, opacity × 1.3 + 0.24. Gallery light-backdrop cells use it (reviewed: low-D green now reads on light; amber turns olive but stays distinct from green and red).
- Not done: the pill/panel glass keep their fixed smoked tint (their high-alpha fill already reads on light backgrounds).

## Glow and glass, design pass 2 (2026-12-11)
- **Glow is painted, not gradiented.** CSS gradients quantise after blending; a dim colour fading over a dark screen has only a few 8-bit levels to fall through and bands visibly. `ui/src/design/glowPaint.ts` paints the light per pixel into a canvas with ±½ LSB interleaved-gradient-noise dither: a 2–3 px white-hot rim on the edge, a short saturated body (σ ≈ 7 px) and a light haze (σ ≈ 22 px). Thin but unmistakable; opacity floor raised to 0.45.
- **Hue flow** (after system assistant edge lights): neighbouring hues (±30–45° around the state hue) drift slowly along the edge. The strip is painted once, two periods tall and seamlessly periodic, and the flow is a compositor-only `translate` driven by the existing 2 Hz tick. A static CSS mask applies the end fade (`alongMask()`). Repaint happens only on a colour or ink change (ADR 0006).
- **Glow ↔ pill are one liquid, one motion each way.** Both windows are centred on the same edge point. Going in, the capsule floods with the glow colour, thins into a bright line, slides onto the edge and stretches along it. While it is still moving, the glow fades in at that line's exact size and place (`--glow-gather`) and keeps spreading in a single ease-out. The first version had a separate bead and an overshoot spring; the owner read that as two phases, so there is no second beat and no bounce. Coming out is the same motion in reverse: the rim swells into the liquid capsule, which drains to glass. Native windows never move (PROMPT §8); one-shot CSS and motion only. Dev stage: `/morph.html` (Space toggles).
- **Frost.** At 78% the tint let busy UI behind the panel compete with its text. Glass is now 92–95% dense with a soft top sheen and 5% grain. Text is legible over a striped busy backdrop, with only a hint of what's behind. Native Acrylic stays out: it renders the inactive fallback on our windows, and DWM can't give the panel its 28 px corners.
