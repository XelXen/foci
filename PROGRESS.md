# PROGRESS

## Handoff (latest session on top)

### 2026-12-21: v0.4.0
- **Done:**
  - Merged pull request #1 (Divyam Arora): a break hatches the block's egg, each hatch is rated on its own block's drift, and deleting all data removes the AI keys.
  - A session past midnight is filed in one part per day (`day_parts.rs`, audit item 20). When the date changes, the finished day's share is saved as a session row of its own and that day's total is settled. Today, lifetime hours and the quests count only today's part.
  - The AI judge asks again after a minute about a window it could not answer (`ai_service.rs`). The log rotates whenever it passes 1 MiB, not only at start (`logging.rs`). The website writes its style variables only when they change.
  - Settings → About → Latest version opens the release page in the browser (`open_releases`). foci still never checks for updates itself.
  - The CI, Pages and release workflows use the Node 24 releases of their actions.
  - README: the launch film (`docs/images/film.jpg`, linking to YouTube), the glow key, the living tank, hatching, the chronicle and the first run, with screenshots retaken by `just showcase` and reviewed by eye. The website links the film in its header and footer.
  - Docs: user guide, privacy, audit, the AGENTS code map, and `docs/release-notes/v0.4.0.md`.
- **Evidence:** the evidence log, 2026-12-21.
- **Not done:** the README's pill still shows an empty goal (0%), as before: the mock always starts with no focus today.

### 2026-12-15: the wordmark
- **Done:** the name is now the owner's drawing (Space Grotesk, -4%) wherever it is a logo: panel header, the welcome screen, the site's header, footer and both of its panels, and the share thumbnail. Mark and word are one drawing, so the f is always exactly as tall as the mark and level with it.
- **Baseline review:** 11 baselines renewed, each compared with the old one by eye. Only the logo changed, apart from a settled pearl count in `deep-decor` and one pixel of chart noise in `panel-stats`.

### 2026-12-13 (late): the website and thumbnail show The Deep
- **Done:**
  - `site/`: chapter 05 is now a sticky dive through the seven zones (scroll = lifetime hours, 0 → 1,000 h), drawn by the app's own tank renderer. Tap a creature to meet it, tap water to feed. Then a hatch demo (odds, pity and zone pool as in `reef::hatch`), an evolution lab (founders stay, offspring breed and are selected by the water, as in `reef::genes`), and the decor shop in pearls. The tree and dew are gone. The glow and the pill are unchanged.
  - The site's panel has the four tabs (Home, Deep, Plan, Stats). Finishing a session in it hatches a creature into its Deep tank.
  - `site/deep.js` is bundled from `ui/src/deep` and `config/reef.toml` by `scripts/build-site.mjs` (entry `scripts/site-deep.ts`), so there is no second renderer to keep in step. The chapter's page code is `site/deep-page.js`; `main.js` keeps the panel.
  - The genome and hatch helpers in `scripts/site-deep.ts` are a TypeScript port of `reef::genes` and `reef::hatch`. If those change, update the port too.
  - Thumbnail (`assets/brand/og.html`): a round porthole onto a Twilight Zone tank beside the pill on the green edge. Re-rendered `site/assets/og.png` (2560×1440) and `assets/brand/social-preview.png` (1280×640, 692 KB).
- **Evidence:** checked in the browser at 1440×900 (and the layout at 375×812): the dive from the Shallows to the Trench, picking and feeding, the hatch, 120 births in the Abyss (glow 0.10 → 0.63), the shop, all four panel tabs and hatch-on-done. No console errors. Both thumbnails reviewed by eye at full size.
- **Not done:** not pushed. Pushing `main` redeploys the public site, so that waits for the owner.

### 2026-12-13: v0.3.0 "The Deep" — design system, game, super-app (ADR 0008)
- **Done:**
  - **Design system foci 2:** `design/system.css`, `components/ui.tsx`, `docs/design/tokens.md`. 4-pt spacing, 7-step type ramp, one radius scale, accent and rarity palettes, lucide icons, tactile buttons, segmented controls, a tab bar with a sliding indicator, sheets, rolling numbers and bursts. Settings, Onboarding and Ask inherit it through scoped CSS.
  - **The Deep replaces the tree:**
    - `foci-core::reef`: hatching odds with pity and golden eggs, levels, daily quests, achievements, genomes, and `evolve` (breeding, mutation, selection by zone).
    - Store migration 4: creatures, tasks, day counters, session mood.
    - `deep.rs` / `deep_progress.rs` / `commands_deep.rs`: hatch on block end and on a partial session of 15 min or more, the shop refused during focus, streak shields, the `hatched` event.
    - UI: a procedural canvas tank (`ui/src/deep/`) with 16 body plans drawn from genes, schooling, feeding by tap, startle, murk while drifting, and zone looks from the Shallows to the Trench. The hatch reveal, the field guide, decor and awards.
  - **Panel rebuilt** as Home / Deep / Plan / Stats:
    - Home: the hero ring with the incubating egg, modes 25/50/90 and tasks, guided breathing on breaks, opt-in soundscapes (WebAudio), quests, today.
    - Plan: tasks with block estimates and drag to reorder, an inbox that turns thoughts into tasks, reminders.
    - Stats: this week vs last, focus by hour, records, moods.
    - A session-end reflection with mood.
- **Evidence:**
  - `just verify` green: 12 app tests, 11 reef tests, 8 store tests, and Playwright 25 passed / 9 skipped.
  - New `panel.spec.ts` (12 flows) and `screens.spec.ts` (11 baselines).
  - `just e2e-app` 5/5 against the release build. The new test checks The Deep and tasks through the real core and store.
  - `just perf` (release):
    - First run: 137 MB / 2.33%, over the 2% budget.
    - Fix: the hidden panel re-rendered every second on a clock it didn't need (`useNow(1000, visible)`).
    - After the fix, four runs: 2.04%, 2.07%, 1.73%, 1.32% at 134–138 MB.
    - Per-process split, one 45 s run: GPU 0.80%, renderer 0.45%, other WebView2 0.24%, foci.exe 0.10%.
    - v0.2.1 measured 1.5–1.7%. **Watch item:** re-measure on a quiet machine before release; two runs landed marginally over.
- **Baseline review:**
  - All 19 old `widget-*` baselines removed; 16 new ones added; `panel-settings`, `onboarding-ask` and `widget-ask-replied` updated.
  - Each was checked by eye. Two bugs were caught in review: creatures drew at 30% size in still frames, and the reveal backdrop was see-through. Both are fixed.
  - The abyss and kelp tanks read well, and every screen uses the same type ramp and surfaces.
- **Decisions:**
  - Hero states use enter-only transitions. `AnimatePresence mode="wait"` could stall behind a paused exit.
  - A soundscape outlives the panel but not the session (ADR 0008 amended).
  - The AGENTS rAF invariant now has one bounded exception: the tank and the ready egg, only while visible.
- **Not done:**
  - The website and share thumbnail still show the tree.
  - `just showcase` screenshots have not been regenerated.
  - The tree code and data remain but are unused by the panel.
- **Next command:** `just verify && just e2e-app && just perf`, then tag `v0.3.0` (ask the owner first).


### 2026-12-11 (night): new logo, v0.2.1
- **Done:** the owner's logo is in `assets/brand/` (`icon.png` app tile, `mark.png` transparent mark). The Tauri icon set is regenerated from `icon.png` (`pnpm tauri icon`; the Android/iOS outputs are dropped). The mark is in the panel header and on the welcome screen, and the README has the logo. Version 0.2.1.
- **Evidence:** `just verify` green; baselines `onboarding-ask.png` and `panel-settings.png` updated after review.

### 2026-12-11 (evening): onboarding, v0.2.0
- **Done:** first-run onboarding (`ui/src/widgets/Onboarding.tsx`). It asks "new or experienced?": new users get a six-step tour that ends in an optional first session, experienced users get a quick-setup screen. It fills the panel at a fixed size (the footer never moves) and can be replayed from Settings. Mock `?firstrun` shows it in dev. Tested by `ui/tests/onboarding.spec.ts` (5 tests, baseline `onboarding-ask.png`) and the first real-app test. Version 0.2.0.
- **Evidence:** `just verify` green; `just e2e-app` 4/4.
- **Next command:** tag `v0.2.0`, watch `release.yml`.

### 2026-12-11 (later): public on GitHub, CI/CD, v0.1.0
- **Done:** repo public at https://github.com/XelXen/foci (NIM account id scrubbed from history before the first push; the pre-scrub branch stays local as `backup/pre-scrub`). `ci.yml` is green on every job (Windows verify + panel flows, Windows release build + real-app E2E with installer artifacts, core on Linux/macOS). `release.yml` publishes tagged releases. Seamless pill retract.
- **Next command:** `git push origin main`, wait for CI, then pick from "Now".

### 2026-12-11: perf regression, glow pass 2, liquid pill, frost
- **Done:** found and fixed an idle-CPU regression (bursts up to 1.9 cores from restarting CSS transitions); glow repainted per pixel with dither (no banding), thin rim with hue flow; glow ↔ pill liquid morph; frosted (denser) glass for legible panel text; fixed a bug where a flinch left the glow blank; binary renamed `foci.exe`, bindings exporter out of the bundle; real-app E2E asserts the glow handoff.
- **Next command:** `just verify && just e2e && pnpm tauri build && just e2e-app && just perf`.

### 2026-12-10, session 1 (later): Ask, baselines, URL worker
- **Done:** Ask widget (quick commands offline; assistant with validated tool calls when AI is on), modelbench `ask` suite (30 cases: bolt-e4b 100%, laguna 93%) → Phase 3 gate met; Playwright baselines for every panel widget/state (frozen clock, UTC); tree renderer frame minimum (young trees no longer zoomed); UIA URL reads on a worker thread (ADR 0004 follow-up).
- **Commits:** unsigned from here on when pinentry blocks (owner's instruction, 2026-12-10).
- **Next command:** `just verify && just e2e`, then pick from "Now".

### 2026-12-10, session 1 (continued): phases 1–5 on Windows
- **State:** a working Windows app. Sensing → classifier → drift engine → glow, pill and panel; sessions, breaks, alarms, parking lot, ledger, heatmap; AI judge and summaries (optional); the tree, Forest and garden; settings, onboarding, export/delete; NSIS + MSI bundles. `just verify`, `just e2e` and `just perf` are green locally.
- **Commits:** the GPG-signed commit of the spikes was waiting on the pinentry passphrase dialog. Everything after it is uncommitted in the working tree until the owner enters the passphrase (see Needs human).
- **Not done (honest):** Ask widget with tool calls and the AI widget composer (Phase 3 tool-call gate); per-widget visual baselines; real-app E2E via tauri-driver (push → pill → panel); adaptive ink from a wallpaper luminance sample (ADR 0002); moving UIA URL reads to a worker (ADR 0004); macOS (deferred by the owner).
- **Next command:** `just verify && just e2e`, then pick from "Now".

## Now
- [x] Ask widget + tool-call suite (`just bench-ask`: bolt-e4b 100%, laguna-xs-2.1 93%)
- [x] Widget visual baselines (`ui/tests/widgets.spec.ts`, 26 images, reviewed)
- [x] UIA URL reads on a worker thread (ADR 0004)
- [x] Real-app E2E (`just e2e-app`, WebView2 DevTools; tauri-driver not needed)
- [x] Adaptive ink (ADR 0002)
- [x] Glow pass 2 + liquid pill + frost (ADR 0002)
- [ ] Taste review of the morph on real hardware (owner)
- [ ] Live browser re-measure of URL timing after the worker change (needs someone switching tabs)

## Phase checklist
### Phase 0: Foundations & spikes  [gate: ☑ CI green on Windows since 2026-12-11]
- [x] scaffold + justfile + CI workflow (runs on GitHub)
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
### Phase 2: Pill & panel  [gate: ☐ E2E is mock-bridge only; per-widget baselines ✓]
- [x] pill: reveal/retract, hit-test click-through, proximity fade when pinned, variants (timer, goal, alarm, task)
- [x] panel: Now (+ one-tap correction), Today + 20-week grid, Tree, Ledger (with summaries), Alarms, Parking lot, Settings, Onboarding
- [x] 8 Playwright flows (`just e2e`)
### Phase 3: AI layer  [gate: ☑ locally: judge 97%, tool calls 100%, VCR tests, usable with AI off]
- [x] foci-ai: OpenAI-compatible router, token bucket, circuit breaker, 404/empty-content fallthrough, VCR tests
- [x] judge in the app (deduped, newest-only queue), summaries with deterministic fallback, keys in Credential Manager, local-only strips titles/domains
- [x] modelbench `judge` with 30 fixtures → bench/REPORT.md; routing laguna → bolt
- [x] Ask widget + tools (strict JSON protocol, validated in foci-ai; nothing destructive)
### Phase 4: Tree & garden  [gate: ☑]
- [x] deterministic generator + life (stages, vitality, wilting, death after 7 low days, 14-day grace), snapshot hashes
- [x] canvas renderer (unfurl, droop, desaturation, species, cosmetics), Forest, Dew/Rain, break-only garden
- [x] property test: purchases and Rain never change growth
### Phase 5: Polish & ship  [gate: ☐ Windows 10 untested, unsigned]
- [x] onboarding, settings, export/delete, autostart, NSIS + MSI, docs/RELEASE.md, showcase screenshots
- [ ] updater + signing (ADR 0007: needs owner keys)

## Evidence log
- 2026-12-21 v0.4.0: `just verify` green before each commit (cargo test: core 57, desktop 22, including the midnight, AI retry and log rotation tests; vitest ui 25, modelbench 13; Playwright 29 passed, 10 skipped). `just e2e` 13/13. `pnpm tauri build`: foci_0.4.0_x64-setup.exe 3.06 MiB, foci_0.4.0_x64_en-US.msi 4.04 MiB. `just e2e-app` 5/5 on the release exe. `just perf`: 129 MB / 0.62% and 128 MB / 0.86% over 60 s (budget 180 MB / 2%).
- 2026-12-21 website in the browser: idle frames write no styles (0 writes in 1.5 s); the pointer light, scroll value and heading parallax still update; no console errors. The header fits the Film link at 1024 px and hides its text links at 1000 px and below.
- 2026-12-11 GitHub Actions `ci` on 1d5a702: verify-windows ✓, app-windows ✓ (release build + real-app E2E on the runner), core on ubuntu ✓ and macos ✓.
- 2026-12-11 `just perf` (release, foci.exe): 131 MB / 1.50%, 133 MB / 1.71% (budget 180 MB / 2%). Before the fix: 6.1% and bursts to 190% (CPU timeline over 120 s; per-process split renderer 77% / GPU 21%).
- 2026-12-11 `just e2e-app`: 3/3 on the release exe, including glow `data-pill` handoff on reveal and spill-back on retract.
- 2026-12-11 Glow A/B over DevTools: glow page 3% → 0.3% after painting once and flowing by translate.
- 2026-12-10 `just bench-ask` (30 cases): nemotron-3.5-bolt-e4b 100% (p50 606 ms, p95 911 ms), laguna-xs-2.1 93% (p50 486 ms). First prompt scored 83%/57%; failures were acting on questions and refusing in prose. Explicit rules + two examples fixed both.
- 2026-12-10 `ui/tests/widgets.spec.ts`: 26 baselines, stable over 3 repeats.
- 2026-12-10 `just perf` after the URL worker: 128 MB, 1.5–1.6% idle CPU (two runs; budget 2%). Split: foci-desktop 0.03%, WebView2 renderer 0.8%, GPU process 0.5%. Up from 0.6% earlier the same day with no new UI timers; watch item: re-measure on a quiet machine.
- 2026-12-10 `just verify` green: fmt, clippy -D warnings, bindings check, eslint, tsc, cargo test (core 38 unit + 6 invariants + 26 scenarios + 2 economy properties; ai 14; store 8; desktop 7), vitest (ui 16, modelbench 12), Playwright gallery.
- 2026-12-10 `just e2e`: 8/8 flows (session, correction, parking lot, alarms, garden open/closed, settings, keyboard/labels).
- 2026-12-10 `just perf` (release): 268 MB / 12.9% → 129 MB / 0.54% after ADR 0006.
- 2026-12-10 `just bench`: laguna-xs-2.1 97% (p50 256 ms), bolt-e4b 90% (p50 343 ms); reasoning models 0% valid.
- 2026-12-10 real app (debug): panel renders against the live runtime; sensing shows the foreground app; capture exclusion active (screenshots need `FOCI_ALLOW_CAPTURE=1` in debug).
- 2026-12-10 `pnpm tauri build`: foci_0.1.0_x64-setup.exe 3.4 MiB, foci_0.1.0_x64_en-US.msi 5.9 MiB.

### Visual critique log
- Glow v2 → v3 (owner: "looks cheap", "banding", "thin but visible", Siri / Gemini Live style): CSS blob → dithered canvas edge light with white-hot rim and drifting neighbour hues; narrowed after feedback. Reviewed in gallery-glow.png on light, dark and busy backdrops.
- Pill morph (frames from `/morph.html`): glow pinches, liquid capsule pours out and drains to glass; retract floods, sinks, spills a bead that springs back into the glow.
- Panel frost (owner: "transparent, text not legible"): 78% → 92–95% tint, sheen, grain; busy striped backdrop now only a hint.
- Widgets v1 (baselines): review caught young trees and stumps zoomed to fill the card (now a sapling-sized frame minimum, so growth reads) and the Ask reply in all-caps caption style (now 12 px dim ink).
- Glow v0 → v1: see gallery-glow.png (Gaussian falloff, higher floor opacity). Light-backdrop washout remains (adaptive ink).
- Panel v1 (panel-session.png): calm, monochrome, numerals carry the hierarchy. Heatmap toned down to white ink (green is reserved for state).
- Tree v1 → v2 (trees.png): v1 was one segment per day (sparse, columnar), trunk too thick. v2 grows up to 6 shoots/day, weaker phototropism on side branches, pipe-model exponent 0.42 with a width cap. Reads as a tree; wilting saplings go grey as intended.

## Needs human
- [ ] GPG signing: the pinentry prompt does not reach agent sessions, so when it times out a commit goes in unsigned (the owner's call). A signed commit needs the owner at the keyboard.
- [ ] Rotate the NVIDIA key that was pasted in chat (build.nvidia.com).
- [x] Commit 1dc1b04 had the NIM **account id** in error text in bench/results. History was rewritten, and no branch on GitHub contains it (checked 2026-12-21). The local branch `backup/pre-scrub` and `refs/original` still do: never push them.
- [ ] NVIDIA API terms for shipping NIM as a default (ADR 0005).
- [ ] Design reference images → `docs/design/references/`; real wallpaper backdrops → `docs/design/backdrops/`.
- [ ] Code-signing certificate and updater keys (ADR 0007).
- [ ] Precision-touchpad laptop for the edge push; a Windows 10 22H2 machine.
- [x] GitHub remote and CI (XelXen/foci, 2026-12-11).
