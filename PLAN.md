# foci — Product & Engineering Plan

> A focus companion that lives on the right edge of your screen as a single point of light.
> It watches gently, never blocks, never nags, and grows a tree out of the hours you actually work.

This document is the source of truth for **what** foci is and **how** it is built. The build agent reads it together with `PROMPT.md` (how to work) and maintains `AGENTS.md` (what it has learned). When this plan and reality disagree, the agent records the disagreement in an ADR (`docs/adr/`) and updates this file — it does not silently drift.

---

## 0. Product principles (non‑negotiable)

These are the tests every feature, pixel and line of code must pass. If a change violates one, it is wrong even if it works.

1. **Peripheral first.** 95% of the time foci is one soft glow at the edge of vision. Anything that needs foveal attention must be requested by the user (push, click, hotkey).
2. **Never block, never nag.** No app blocking, no website blocking, no modal popups during focus, no sounds the user didn't ask for. foci *makes you feel* the drift; it never *stops* you.
3. **Forgiving by design.** Falling off is gradual, coming back is fast. A 10‑second glance at a message costs nothing.
4. **Do few things perfectly.** A feature ships only when it is polished, tested and fast. Cut scope before cutting quality.
5. **Glass, light, ticks.** No opaque surfaces, no hard borders, almost no color. Color means *state*, nothing else. Time is drawn as tick marks.
6. **Private by default.** Activity data never leaves the machine unless the user asks a question that needs it. Screenshots are taken only on explicit request.
7. **Calm performance.** Idle CPU < 1%, RAM < 180 MB across all processes, zero dropped frames in animations, no fan noise. A focus app that heats the laptop has failed.

---

## 1. The experience

### 1.1 Three levels of presence

| Level | Name | What the user sees | How it appears |
|---|---|---|---|
| **L1** | **Glow** | A soft, blurred light bleeding in from the right edge, vertically centered. Green and dim when focused; shifts to amber, ember, red as drift accumulates. | Always on while foci runs. Click‑through — it never intercepts the mouse. |
| **L2** | **Pill** | A small vertical glass capsule (~44×150 px) that slides out of the glow. No text. Status dot on top, vertical tick‑bar for the current block, notches for completed blocks. | The **edge push**: cursor pinned at the right edge while the mouse keeps moving right (deliberate force, like the macOS Dock reveal). Also: hotkey. Retracts after cursor leaves + 1.2 s. |
| **L3** | **Panel** | A tall glass sidebar (~380 px wide, ~72% screen height) with modular widgets, composed by the AI layer. | Click the pill, or hotkey. Esc / click outside / push left to dismiss. |

**Pinned pill (L2 → persistent).** Any pill *variant* can be pinned to become the always‑on element, replacing the glow until unpinned or finished:
- **Timer pill** — pomodoro or plain countdown; ticks drain top‑to‑bottom.
- **Task pill** — progress through a multi‑step task (e.g. 3/5 notches lit).
- **Alarm pill** — countdown to the next alarm the user set.
- **Goal pill** — today's focus minutes vs target as a filling column.

A pinned pill uses **proximity fade**: ~35% opacity when the cursor is far, 100% when the cursor comes within ~160 px. It can be dragged vertically along the right edge only (snaps to edge; remembers position per monitor). The status glow persists as a soft halo *behind* the pinned pill, so focus state is never lost.

### 1.2 The glow (the heart of the product)

The glow is a radial light, ~110 px wide and ~360 px tall, mostly off‑screen, so only its soft inner half bleeds in. It is the product's signature; it receives more tuning than any other component.

**Color is state.** One continuous gradient driven by the *drift level* `D ∈ [0,1]`:

| D | Hue | Feel |
|---|---|---|
| 0.00 | Green `#1ED47A`‑ish | "You're doing great." |
| 0.35 | Yellow‑green → amber | "Hey." |
| 0.55 | Amber `#F2A23A`‑ish | "You've wandered." |
| 0.80 | Ember `#E8572A`‑ish | "This is costing you." |
| 1.00 | Deep red `#C8202A`‑ish | "The tree is hurting." |

Interpolate in **OKLCH**, never RGB (RGB mixes through mud). Final colors are tuned during the design pass; these are starting points.

**Intensity.** Base opacity ~0.16 at D=0. It rises with D (to ~0.75 at D=1) and the glow grows taller (360 → 520 px). Growing in size is the "getting hurt" feel.

**Motion rules (strict).**
- At D < 0.75: **no motion** except an imperceptible breathing (±4% opacity, 10 s period). Motion attracts the eye; a focus tool must not move.
- **Flinch:** when D crosses into a new band (amber, ember, red), one soft swell: +25% intensity over 400 ms, settling over 1.6 s. One flinch per band per drift episode. Never repeating.
- At D ≥ 0.75: slow pulse (0.1 Hz). This is the only repeated motion in the product, and it exists only while the user is actively distracted.
- **Recovery bloom:** when the user returns to work and D falls below 0.2, a short soft brightening in green, then settle. This reward is what makes users love the product; tune it carefully.
- `prefers-reduced-motion` / OS reduce‑motion → no pulse, no flinch; color only.

### 1.3 The focus engine (drift model)

Runs in the Rust core at 1 Hz (event‑driven where possible), fully deterministic, fully testable with a simulated clock.

**Activity classes:** `OnTask`, `Neutral` (system UI, file pickers, foci itself, meetings, unknown‑while‑judging), `OffTask`, `Away` (no input > 120 s; pauses the session clock, no penalty), `Break`.

**Drift dynamics (defaults; all live in `config/focus.toml`, tuned with scenarios):**
- **Grace:** the first 15 s of continuous OffTask adds nothing.
- **Rise:** after grace, D rises along an ease‑in curve, reaching 0.5 at 60 s of continuous OffTask and 1.0 at ~150 s.
- **Recovery:** on return to OnTask, D decays exponentially with a half‑life of 6 s. Recovery is ~10× faster than the fall. This asymmetry is the core of "forgiving".
- **Neutral:** freezes D; no rise, no decay.
- **Flicker guard:** if there are > 6 OnTask↔OffTask switches within 5 min, D gets a floor of 0.15 that decays over 3 min. This stops "tab‑flicking" from gaming the meter without punishing single glances.
- **Unknown activity:** treated as Neutral for up to 20 s while the classifier decides; if still unknown, it is treated as OnTask (benefit of the doubt).

**Session quality** `Q = focused_minutes × (1 − mean(D))`, computed per session and aggregated per day. Q feeds the tree and the heatmap.

**Invariants (property‑tested):** D is always within [0,1]; recovery time from D=1 to D<0.1 is under 25 s of OnTask; Neutral never changes D; any 10 s OffTask blip leaves D = 0; the engine is a pure function of (config, event stream, clock).

### 1.4 Knowing what "distracted" means: intent‑first sessions

foci does not use a global blocklist. **Every session starts with intent:** a one‑line answer to "What are you working on?" (prefilled from the last session or the calendar; skippable, in which case foci falls back to category priors).

**Classification pipeline (fast → slow; first confident answer wins):**
1. **User rules:** always‑on‑task / always‑off‑task, learned from one‑tap corrections ("that was work").
2. **Session cache:** the activity signature (`app + domain + normalized title tokens`) already judged in this session.
3. **Priors:** a curated local table of categories (IDEs, terminals, docs = likely OnTask; social feeds, video sites, games = likely OffTask), weighted by intent.
4. **AI judge (async, cached):** a small, fast model receives `{intent, app, domain, title}` (never a screenshot) and returns `{label, confidence}` as strict JSON. Timeout 2.5 s, after which it falls back to (3).

**Privacy controls:** window titles can be redacted to app+domain only; "local‑only mode" routes the judge to a local model (Ollama/LM Studio) or disables it.

**Corrections are one tap** in the panel's "Now" widget or via the pill's long‑press menu. Each correction writes a user rule and retro‑adjusts the last episode's D trace in storage. Users must feel the system learns from them.

### 1.5 Sensing (per platform)

All sensing lives in `crates/foci-sense` behind one trait:

```rust
trait Sensor {
    fn subscribe(&self) -> Receiver<ActivityEvent>; // foreground changes, title changes, idle edges
    fn capture_screen(&self, scope: CaptureScope) -> Result<Image>; // ONLY on explicit user request
}
```

**Windows (primary):**
- Foreground changes: `SetWinEventHook(EVENT_SYSTEM_FOREGROUND)` and `EVENT_OBJECT_NAMECHANGE` on the foreground window. Event‑driven, not polling.
- Process: `GetWindowThreadProcessId` → `QueryFullProcessImageNameW`.
- Browser URL/domain: UI Automation on the address bar for Chrome, Edge, Firefox, Brave, Arc and Opera (per‑browser strategies, cached element paths). Fall back to the title.
- Idle: `GetLastInputInfo` sampled every 5 s.
- Presentation and fullscreen awareness: `SHQueryUserNotificationState` (`QUNS_PRESENTATION_MODE`, `QUNS_RUNNING_D3D_FULL_SCREEN`, `QUNS_BUSY`) → hide L1 and suppress everything during presentations and fullscreen games.
- Screen capture: Windows.Graphics.Capture, excluding foci's own windows (`SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` on all foci windows).

**macOS (secondary):** `NSWorkspace` activation notifications; Accessibility API for titles (permission onboarding); browser URL via AX or AppleScript per browser; `CGEventSource` idle; ScreenCaptureKit for on‑request capture; `NSWindow.sharingType = .none` to exclude foci from captures.

**Linux (tier 3, best‑effort):** X11 via `_NET_ACTIVE_WINDOW`; on Wayland, degrade gracefully to manual sessions with timers only, and say so in the UI.

### 1.6 Windows (OS windows) & the edge push

foci runs **three native windows**, all frameless, transparent, always‑on‑top, out of the taskbar and Alt‑Tab (`WS_EX_TOOLWINDOW`), and never stealing focus (`WS_EX_NOACTIVATE`):

| Window | Size | Input |
|---|---|---|
| `glow` | ~140×560, at right edge of the *active work monitor* | Fully click‑through (`set_ignore_cursor_events(true)`) |
| `pill` | ~72×200 (includes shadow room) | Interactive only inside the capsule (toggle click‑through by hit‑testing on cursor move) |
| `panel` | ~420×(0.72 × screen height) | Interactive; focusable only when the assistant input is used |

**Fixed‑size windows, animated content.** Windows are never resized or moved during animations. Acrylic and Mica are known to lag when windows resize or drag on several Windows builds. All slide, scale and fade animations happen inside the webview.

**Edge push detection (Windows):** a hidden message‑only window registers Raw Input (`RIDEV_INPUTSINK`) for mice and receives relative motion deltas even when the cursor is clamped at the screen edge. Algorithm:
1. The cursor is within 2 px of the right edge of the monitor hosting the glow, and the vertical position is within the glow's band (±220 px of center; configurable to "anywhere").
2. Accumulate positive X deltas over a sliding 350 ms window; reveal the pill when the sum exceeds a threshold (default 90 counts, scaled by DPI and pointer speed).
3. If the right edge borders another monitor (the cursor can pass through), fall back to **dwell**: cursor within 2 px of the edge for 450 ms with velocity < threshold.
4. Precision touchpads: Raw Input also delivers deltas; validate on a real device. Never react to a two‑finger edge swipe (that belongs to the OS).

macOS uses `CGEventTap` or a global `NSEvent` monitor for mouse‑moved `deltaX` under the same algorithm.

**Multi‑monitor:** the glow lives on the monitor with the foreground window (debounced 2 s; moves with a soft fade, never a jump). Per‑monitor DPI v2 awareness throughout.

### 1.7 The look: "Glass, light, ticks"

**Surfaces.** Every surface is translucent glass that takes its color from what's beneath it. There are no opaque fills and no hard borders. Edges are defined by:
- a **specular rim**: 1 px inner highlight, gradient from `rgba(255,255,255,0.22)` at top‑left to `0.04` at bottom‑right (inset shadow, not a border);
- a **contact shadow**: very soft, large radius, low alpha (`0 20px 60px rgba(0,0,0,0.25)`);
- **noise**: a 2–3% grain layer to prevent banding and give the glass a "material" feel.

**Glass implementation, a decision the build must earn (see Phase 0 spike):**
- **Option A, system backdrop (preferred if it passes):** DWM Acrylic (Win10 1809+/Win11) or Mica Alt via `window-vibrancy`/Tauri effects, with a transparent webview on top. Shape the window with `DWMWA_WINDOW_CORNER_PREFERENCE` and/or `SetWindowRgn` to get capsule and rounded‑panel shapes. macOS: `NSVisualEffectView`, or Liquid Glass on macOS 26+ where the crate supports it. *Known risks:* on Windows 11 22H2+, Fluent Acrylic can't be tinted; the region shape may not clip the backdrop cleanly; there is lag on move and resize (mitigated by fixed‑size windows).
- **Option B, foci's own glass compositor (fallback, or upgrade for "liquid" refraction):** capture the desktop region behind the window with Windows.Graphics.Capture (foci windows excluded from capture), then blur, refract and tint it in a GPU shader (wgpu) on a native layer beneath a transparent webview. This gives full control over shape, refraction, edge lensing and adaptive tint, at a GPU cost that must be measured.
- **Decision gate:** A is chosen if capsule and rounded‑panel shapes render without rectangular artifacts on Win11 23H2+ and Win10 22H2, with < 2% GPU at rest. Otherwise B, if it meets idle GPU < 3% and < 1 frame latency. Record the decision in `docs/adr/0002-glass.md` with screenshots.

**Adaptive tint.** Content color (text, ticks, icons) adapts to the luminance beneath: sample the average backdrop luminance (from the capture in B, or a low‑frequency 8×8 sample of the region in A, refreshed ≤ 1 Hz) and switch between light‑on‑dark and dark‑on‑light ink with a smooth 300 ms crossfade. This is how foci "has no colors" yet always stays legible.

**Color budget.** The only saturated colors are the state hues (green/amber/ember/red) and, sparingly, the tree's life tint. Everything else is white or black ink at varying alpha.

**Typography.** Geist (OFL) for UI and Geist Mono for numerals and ticks. Big numbers in a thin weight (200–300) with tabular figures; denominators small and dim ("78 / 100"). Never more than 3 sizes on one widget.

**The tick motif.** Time is always ticks: the pill's progress, timer rings (radial ticks), the panel's ruler, the heatmap cell edges and the tree's growth rings. Ticks are 1–1.5 px and lit or unlit; the "lit" state is the only state change.

**Motion.** Physics springs only (no linear easing, no fixed durations except fades). Default spring: stiffness 260, damping 30, mass 1. Pill reveal: slide 24 px + scale 0.92→1 + blur 8→0 px, staggered children by 30 ms. The panel slides in from the right with slight overshoot; widgets cascade in. Everything is interruptible mid‑animation.

**Sound.** Off by default. Optional: one soft chime for timer end and one for alarms. Nothing else, ever.

### 1.8 Panel widgets (L3)

A fixed **registry** of widgets. The AI layer composes *which* appear and in *what order*; it never invents new UI.

| Widget | Purpose |
|---|---|
| **Now** | Session intent, elapsed time (big thin numerals), current activity classification with one‑tap correct ("that was work" / "not work"). |
| **Timer** | Pomodoro or countdown with a radial tick ring. Start/pause/skip. Pin‑to‑pill button. |
| **Tree** | Live render of the user's tree; vitality and growth stage. Tap → Garden (only during breaks). |
| **Grid** | GitHub‑style contribution heatmap of daily focus quality (Q), last 20 weeks, with a target line. Toggle to a "tree rings" year view. |
| **Goals** | Daily target minutes (ring), weekly target, streak. Edit inline. |
| **Parking lot** | Quick capture of stray thoughts ("check flight prices"). Sorted by the AI at break time into later / task / discard. |
| **Ask** | Assistant input: questions, "look at my screen", natural‑language commands. |
| **Ledger** | Today's sessions as a tick timeline plus an AI‑written one‑line summary per session. |
| **Alarms** | Upcoming alarms and reminders. |

**Composition rules.** The AI composes at session start, session end, break start and on user request, never more often than once per 5 minutes and never while the panel is open (no layout shifts under the user). Output is a `LayoutSpec` JSON validated against a schema; invalid → deterministic default layout. Examples: before a calendar deadline, Timer and Alarms go first; in a break, Tree, Parking lot and Ledger; first launch of the day, Goals first.

### 1.9 Timers, pomodoro, alarms

- **Pomodoro** defaults 50/10 (configurable; 25/5 preset). **Flow‑aware extension:** at the end of a work block, if D = 0 for the last 5 min and input activity is steady, the block silently extends by 10 min (the pill shows one extra notch), at most twice. Then the break is offered firmly but kindly.
- **Breaks:** the glow turns soft white‑blue (the only non‑state color, "rest"). Distraction doesn't count during breaks. The Garden opens.
- **Alarms and reminders:** scheduled in the Rust core (fire even if the UI webviews are suspended), delivered as OS notifications plus pill emphasis. Natural‑language creation via Ask ("remind me to stretch in 40 min").
- **Autostart** at login (opt‑in during onboarding).

### 1.10 The tree (growth, health, death)

**The tree *is* the history.** A procedural tree generated deterministically from the user's data: seed = user id; each day with focus adds growth; branch length ∝ that day's Q; leaf density ∝ consistency (streak); trunk girth ∝ total lifetime hours. No two users' trees look alike. The tree grows only from real work and cannot be bought.

**Algorithm:** space colonization (attractor points) or a parametric L‑system, seeded and replayed from the daily aggregates. The render is cached; growth animates only when new data arrives (e.g. a soft unfurl at session end).

**Stages:** Seed → Sprout (1 h total) → Sapling (10 h) → Young tree (40 h) → Tree (120 h) → Elder (400 h) → Ancient (1000 h). Thresholds live in config and are tuned for a good first week.

**Health (vitality):**
- **Intraday:** current drift visibly affects the tree when it is open (leaves droop, color desaturates).
- **Daily:** vitality = f(today's Q vs target), smoothed over 3 days. Below 50% of target → wilting branches. Recovery restores them.
- **Death:** only after **7 consecutive days below 30% of target** (weekends/rest days excluded if configured). Death leaves a **stump with a seed**. The stump joins the **Forest** (gallery of past trees with their stats); the new seed starts with a small bonus from the old tree's lifetime. Losing hurts; it never erases history.

**Palette:** the tree is luminous and nearly monochrome: frosted white‑green light against glass. Health shows through saturation and droop, not loud color.

### 1.11 The game layer (optional, break‑only)

| Currency | Earned by | Spent on |
|---|---|---|
| **Sunlight** | Every focused minute, automatically | Nothing. It *is* growth. |
| **Dew** (points) | Deep blocks (≥ 50 min with mean D < 0.15), hitting daily goals, streak milestones, finishing pinned tasks | Cosmetics and companions: species variants (oak, cherry, maple, pine, ginkgo), pots and ground, ambient weather, fireflies and birds, seasonal effects |
| **Rain** | Rare: a 7‑day streak, or one per 1,000 Dew | Revives one wilted branch. The only way to undo damage. |

**Rules:** the Garden and shop open **only during breaks** or outside sessions. During focus the tree is view‑only. No purchase can make the tree grow faster than work does. Ignoring the game entirely is a first‑class path: the tree still lives or dies on focus alone.

### 1.12 The AI layer

**Provider abstraction.** OpenAI‑compatible Chat Completions with streaming, tool calls, JSON mode and vision content parts. Built‑in providers:
- **NVIDIA NIM (development and benchmarking):** `https://integrate.api.nvidia.com/v1`, key from build.nvidia.com. The free developer tier is rate‑limited (commonly ~40 RPM, varies per model) and intended for prototyping and evaluation, not production traffic. *The agent must verify current terms before shipping NIM as a default for end users.*
- **Local:** Ollama / LM Studio (OpenAI‑compatible localhost) for local‑only mode.
- **Bring your own key:** any OpenAI‑compatible endpoint (including paid NIM deployments).

**Roles and routing.** Each role maps to a model chosen by the benchmark (§1.13); the routing lives in `config/model-routing.json`:

| Role | Needs | Calls |
|---|---|---|
| `judge` | Fastest TTFT, strict JSON, cheap | Activity classification (§1.4) |
| `assistant` | Smart, reliable tool calls | Ask widget, natural‑language commands |
| `vision` | Image understanding, OCR‑grade text reading | "Look at my screen" |
| `composer` | Strict JSON to schema | LayoutSpec composition |
| `summarizer` | Concise, faithful | Session one‑liners, parking‑lot sorting |

Each role has a primary and a fallback model; circuit‑breaker on 429/5xx with jittered backoff; global token‑bucket rate limiter shared across roles.

**Tools the assistant can call** (typed in Rust, schemas exported): `start_session(intent, minutes?)`, `end_session()`, `start_timer(kind, minutes)`, `pin_pill(variant)`, `set_alarm(at|in, label)`, `set_goal(daily_minutes|weekly_minutes)`, `park_thought(text)`, `query_stats(range, metric)`, `compose_widgets(layout_spec)`, `look_at_screen(question)` (triggers a capture with a visible indicator), `mark_activity(signature, label)`.

**"Look at my screen":** captures only the monitor under the cursor, excluding foci. A clear capture indicator shows in the pill (a ring of ticks lighting up). The image goes to the `vision` role with the question and is **never stored** unless the user taps "save". Max 1 capture per request; no background captures, ever.

**Prompts** live in `crates/foci-ai/prompts/*.md` with versioned IDs, each with an eval set in `fixtures/`.

### 1.13 Model benchmarking (NVIDIA NIM)

`tools/modelbench`, a standalone CLI (TypeScript, Node 22) run during development and in a scheduled CI job:

1. **Discover:** `GET /v1/models`; filter to chat and vision‑capable models; don't hardcode the catalog (it changes).
2. **Per role, run the eval suite:**
   - `judge`: 300 labeled `{intent, app, domain, title} → label` cases (`fixtures/classifier/*.jsonl`; include adversarial ones like "YouTube tutorial on Rust" vs "YouTube music video"). Metrics: accuracy, macro‑F1, JSON validity, TTFT p50/p95, total latency p50/p95.
   - `assistant`: 80 tool‑calling tasks with gold tool sequences. Metrics: exact tool+args match, semantic pass (validator functions), latency.
   - `vision`: 40 screenshots with questions (code errors, UI states, documents) and gold answers. Metrics: rubric score by a fixed grader model plus exact‑match where possible.
   - `composer`: 50 contexts → schema validity and rule compliance.
   - `summarizer`: 40 session logs → faithfulness checks (no invented facts) and length.
3. **Respect limits:** a token‑bucket at 80% of the observed RPM, exponential backoff on 429, resumable runs (results cached per model×case), and runs at ≥ 2 different times of day to measure latency variance.
4. **Score:** `score = quality^α × speed^β` per role (weights in config; `judge` heavily favors speed, `assistant`/`vision` favor quality). Hard floors: JSON validity ≥ 99%, judge accuracy ≥ 92%.
5. **Output:** `bench/results/<timestamp>.json`, a human‑readable `bench/REPORT.md` (leaderboards per role, Pareto charts as SVG), and a proposed `config/model-routing.json`. A routing change is committed only if it beats the current routing on the role's score with no regression on floors.

### 1.14 Data & storage

Local SQLite (`rusqlite`, WAL mode) in the OS app‑data folder. Migrations are versioned and tested up and down.

Tables: `activity_events` (raw, kept for 14 days then aggregated), `episodes` (classified spans), `sessions`, `drift_samples` (downsampled to 10 s), `daily_aggregates`, `rules`, `goals`, `timers`, `alarms`, `parking_lot`, `tree_state`, `ledger`, `wallet`, `inventory`, `forest`, `settings`.

Export everything as JSON; delete‑all in one click. No telemetry by default. Crash logs stay local (opt‑in upload later).

### 1.15 Onboarding (≤ 60 seconds)

1. A single glass card: "foci grows a tree from your focus." The seed is planted on screen.
2. Permissions explained in one sentence each (macOS: Accessibility; Windows: none required for sensing).
3. Daily target (slider; default 3 h).
4. "Try it": the glow appears; the user is taught the edge push with a ghost cursor animation. They push; the pill appears; they click; the panel opens. Done.
5. Optional: AI provider (NIM key / local / skip for now). foci works fully without AI using priors and rules.

---

## 2. Architecture

### 2.1 Stack decision

**Tauri 2 (Rust core) + React 19 + TypeScript + Vite + Motion**, Windows‑first, macOS second, Linux best‑effort.

Why:
- Windows‑first needs deep Win32/WinRT access (WinEvent hooks, Raw Input, UI Automation, DWM attributes, Graphics Capture). Rust's `windows` crate gives first‑class access in the same process as the app.
- WebView2 is preinstalled on Windows 10/11; bundles are small (~10 MB vs ~150 MB for Electron); idle memory is far lower than Electron.
- Web tech is the fastest path to "art‑grade" animation and typography (CSS backdrop compositing *inside* windows, springs, canvas/WebGL for the glow and tree).
- `window-vibrancy`/Tauri effects give Acrylic/Mica/Vibrancy; a native wgpu path exists if needed.
- Agents write Rust + React/TypeScript reliably; strong typing on both sides with generated IPC bindings.

Rejected: Electron (memory/idle cost, contradicts principle 7); Flutter (weaker Win32 interop for our sensing needs, same DWM backdrop underneath anyway); WinUI 3 / .NET MAUI (Windows‑great but poor macOS story); native per‑platform (two codebases for an agent to keep in sync).

### 2.2 Repository layout

```
foci/
├─ AGENTS.md                 # agent's living memory (CLAUDE.md → symlink/pointer to it)
├─ PLAN.md  PROMPT.md  PROGRESS.md
├─ justfile                  # the only entry point for commands
├─ config/                   # focus.toml, model-routing.json, tree.toml, economy.toml
├─ docs/
│  ├─ adr/                   # 0001-stack.md, 0002-glass.md, ...
│  └─ design/                # tokens.md, motion.md, screenshots/
├─ crates/
│  ├─ foci-core/             # PURE domain: focus engine, drift, sessions, tree gen, economy. No OS, no IO.
│  ├─ foci-sense/            # Sensor trait + windows/ macos/ linux/ + mock/
│  ├─ foci-store/            # SQLite repo, migrations
│  ├─ foci-ai/               # providers, router, rate limiter, tools, prompts/
│  └─ foci-shell/            # window mgmt, edge push, glass backend (A/B), hotkeys, tray
├─ apps/desktop/src-tauri/   # thin Tauri app wiring crates together; commands & events
├─ ui/
│  ├─ src/entries/           # glow.tsx, pill.tsx, panel.tsx, dev.tsx (each = separate window)
│  ├─ src/design/            # tokens.ts, Glass.tsx, Ticks.tsx, springs.ts, ink.ts
│  ├─ src/widgets/           # one folder per widget: Component, states, tests, story
│  ├─ src/plant/             # renderer (canvas/WebGL), consumes TreeModel from core
│  ├─ src/bridge/            # generated IPC bindings (tauri-specta) + mock bridge
│  └─ src/gallery/           # every component in every state (visual-regression target)
├─ tools/modelbench/
├─ tests/
│  ├─ scenarios/*.yaml       # activity timelines → expected drift/state traces
│  └─ e2e/                   # WebDriver (tauri-driver) on Windows
└─ fixtures/                 # classifier, tool-calling, vision, composer, summarizer sets
```

**Rule:** `foci-core` has no dependency on OS, IO, time or randomness. Time and randomness are injected. This is what makes the product testable by an agent.

### 2.3 Data flow

```
OS events → foci-sense → ActivityEvent ─┐
                                        ├→ foci-core::Engine (pure, 1 Hz tick + events) → State
User intents (UI/hotkeys/assistant) ────┘                         │
                                                                  ├→ foci-store (persist)
                                                                  ├→ events → glow/pill/panel webviews
foci-ai::Judge ← unknown signatures ←─────────────────────────────┘
```

IPC: Rust → UI via typed events (`state.updated` at ≤ 4 Hz, coalesced; the glow gets just `{D, phase}`); UI → Rust via typed commands. Types are generated with `tauri-specta`, so there is never hand‑written type drift.

### 2.4 Performance budgets (enforced by tests)

| Metric | Budget |
|---|---|
| Idle CPU (all processes, glow only, 10 min) | < 1.0% avg on a 4‑core laptop |
| RAM (all processes incl. WebView2) | < 180 MB |
| GPU at rest | < 2% (glass A) / < 3% (glass B) |
| Pill reveal (push detected → fully visible) | < 160 ms, 60/120 fps no drops |
| Panel open | < 220 ms to first widget |
| Judge decision (cached) | < 5 ms; uncached p95 < 2.5 s (else falls back) |
| Cold start to glow visible | < 1.2 s |
| Installer size | < 15 MB |

The glow webview throttles to 0 fps when D is static (no rAF loop; CSS only). Hidden webviews are suspended (`TrySuspend` on WebView2) when not visible.

---

## 3. Delivery phases & gates

Each phase ends with a **gate**: every item must be green before moving on. The agent records gate results in `PROGRESS.md` with evidence (test output, screenshots, numbers).

### Phase 0: Foundations & risk spikes
- Monorepo scaffold, `justfile`, CI (GitHub Actions: `windows-latest` primary, `macos-latest`, `ubuntu-latest` for core).
- `tauri-specta` IPC codegen; mock bridge so the UI runs in a normal browser.
- **Spike 1: Glass** (A vs B, §1.7). Screenshots on light/dark/busy wallpapers, GPU numbers → ADR 0002.
- **Spike 2: Edge push** on Windows with mouse and precision touchpad; multi‑monitor edge case → ADR 0003.
- **Spike 3: Sensing:** foreground + title + URL for Chrome/Edge/Firefox; latency and CPU → ADR 0004.
- **Spike 4: NIM smoke:** list models, one judge call, measure TTFT.
- **Gate:** all spikes have ADRs with evidence; `just verify` is green on Windows CI.

### Phase 1: The core loop (glow + engine + sessions)
- `foci-core` engine with config, simulated clock, property tests, 25+ YAML scenarios (glance, doom‑scroll, flicker, meeting, away, return).
- Windows sensing; priors table; user rules.
- Glow window with OKLCH state color, flinch, pulse, recovery bloom, reduce‑motion.
- Sessions with intent; tray menu (start/stop/quit).
- Dev panel (`dev.tsx`): scenario player that drives the real UI from a timeline; D slider; state inspector.
- **Gate:** scenarios pass; glow visually reviewed in gallery screenshots at D = 0, .2, .4, .6, .8, 1 on three wallpapers; idle budgets met.

### Phase 2: Pill & panel
- Edge push → pill; pill variants; pin/unpin; proximity fade; vertical drag along edge.
- Panel with the widget registry, glass primitives, adaptive ink, springs.
- Widgets: Now (with one‑tap correction), Timer (pomodoro + flow extension), Goals, Grid (heatmap + rings), Alarms, Ledger (without AI).
- SQLite store and migrations; daily aggregates.
- **Gate:** E2E flows on Windows (push → pill → panel → start timer → pin → unpin); visual‑regression baseline for every widget in every state; performance budgets.

### Phase 3: AI layer & benchmark
- Provider abstraction, router, rate limiter, circuit breaker, VCR‑style recorded tests.
- `tools/modelbench` complete; first full NIM benchmark; routing committed with `bench/REPORT.md`.
- Judge integrated into classification; corrections retro‑adjust.
- Ask widget: tools, natural‑language commands, "look at my screen" with indicator and exclusion.
- Composer (LayoutSpec) and summarizer (ledger one‑liners, parking‑lot sorting).
- Local‑only mode (Ollama/LM Studio); full no‑AI mode.
- **Gate:** judge accuracy ≥ 92% on fixtures with chosen model; tool‑call suite ≥ 90%; all AI paths have recorded tests; the app is fully usable with AI disabled.

### Phase 4: The tree & garden
- Deterministic tree generator in `foci-core` (snapshot tests: same data → same tree hash).
- Renderer (canvas/WebGL) with growth unfurl, droop and desaturation; stages; death → stump + seed; Forest.
- Economy (Dew, Rain), break‑only Garden, cosmetics, companions.
- **Gate:** 90‑day synthetic histories (diligent, weekend‑warrior, collapsing, recovering) render correctly and produce the expected stages and vitality; the economy can't accelerate growth (property test).

### Phase 5: macOS, polish, ship
- macOS sensing, edge push, vibrancy/Liquid Glass, permissions onboarding.
- Onboarding flow; settings; export/delete; autostart; updater (`tauri-plugin-updater`), signed installers (MSI/NSIS for Windows; DMG for macOS, which needs human‑provided certificates).
- Accessibility: screen‑reader labels on the textless pill, keyboard paths to everything, reduce‑motion, contrast checks on adaptive ink.
- Final design pass: tune glow curves, springs and tree aesthetics against `docs/design/` references.
- **Gate:** full test matrix green; budgets met on Windows 10 22H2 and Windows 11 23H2+; release candidate builds produced; `docs/RELEASE.md` checklist complete.

---

## 4. Testing strategy (everything is tested)

| Layer | Tooling | What |
|---|---|---|
| Domain | `cargo test`, `proptest` | Engine invariants, drift curves, flicker guard, session math, tree determinism, economy cannot buy growth |
| Scenarios | YAML → runner in `foci-core` | Timelines of activity → golden traces of D/phase/Q; diffs printed as sparkline tables |
| Sensing | Trait mocks + Windows integration tests (CI windows runner) | Foreground hook delivers events; URL extraction for each browser (where automatable); idle edges |
| Store | Temp DB tests | Migrations up/down, aggregates, retention |
| AI | Recorded fixtures (VCR), schema tests, live tests behind `FOCI_LIVE=1` | Prompt contracts, tool schemas, JSON validity, fallback paths, rate‑limit handling |
| UI units | Vitest + Testing Library | Widget logic, ink switching, spring configs, LayoutSpec rendering |
| Visual | Playwright against `gallery` in Chromium with the mock bridge | Screenshot baselines for every component × state × light/dark backdrop; threshold 0.1% |
| E2E | `tauri-driver` (WebDriver) on Windows | Real windows: push → pill → panel, timer, pin, alarm firing, assistant tool call with mock provider |
| Performance | Custom harness (`just perf`) | Idle CPU/RAM/GPU over 10 min, reveal latency (instrumented timestamps), cold start |
| Accessibility | axe‑core in Playwright; manual checklist | Labels, focus order, contrast across backdrops |

**`just verify`** runs fmt, clippy (deny warnings), eslint, tsc, cargo tests, scenarios, vitest and Playwright visual tests. It must be green before every commit. `just verify-full` adds E2E and perf (CI and pre‑release).

---

## 5. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Glass shapes look rectangular or laggy on Windows | Spike in Phase 0 with decision gate; Option B compositor as fallback; fixed‑size windows |
| Edge push conflicts with OS gestures or multi‑monitor | Raw Input deltas plus band restriction; dwell fallback; hotkey always available |
| Classifier feels wrong → users feel judged unfairly | Intent‑first; grace period; benefit of the doubt; one‑tap corrections that retro‑adjust; fixture evals with adversarial cases |
| Punishment causes rage‑quit | Asymmetric recovery; slow death (7 days); stump + seed; Forest preserves history |
| Free NIM tier unsuitable for production traffic | NIM for dev/bench; BYOK, local and paid endpoints for users; app fully works without AI |
| Privacy fear | Local‑first; titles redaction; no background screenshots; capture indicator; export/delete all |
| Webview overhead | Suspend hidden webviews; glow is CSS‑only; budgets enforced in CI |
| Agent drift over a long build | AGENTS.md, ADRs, PROGRESS.md, gates, generated types, `just verify` before every commit |

---

## 6. Things that need a human

The agent must list these clearly in `PROGRESS.md` and continue with everything else:
- NVIDIA API key (`NVIDIA_API_KEY` in `.env`, never committed).
- Code‑signing certificates (Windows Authenticode, Apple Developer ID).
- Taste review of the glow, pill, panel and tree on real hardware (the agent supplies screenshots and GIFs from the gallery and E2E runs).
- Precision‑touchpad validation of the edge push on a physical laptop.
- Final product name, domain and trademark checks.
