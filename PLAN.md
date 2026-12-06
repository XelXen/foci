# foci — Product, Design & Engineering Plan

> **Status:** Canonical build specification for the first production-oriented desktop release  
> **Plan date:** 2026-12-05  
> **Initial target:** Windows 11 x64  
> **Future target:** macOS, using a separate native desktop adapter  
> **Product principle:** Help the user spend less time managing productivity and more time doing meaningful work.

---

### Implementation status (2026-12-05)

Honest snapshot of the current build. A phase is "done" only with recorded evidence; unrun checks are marked as unrun.

| Phase | Status |
|---|---|
| 0 — Repository reconnaissance and build plan | done — repository was docs-only; environment probed and recorded in `AGENTS.md` |
| 1 — Desktop shell and glass foundation | done for the renderer and Tauri config; the app launches natively, overlay *behavior* still unverified by a human |
| 2 — Local domain core and persistence | done — SQLite migrations, tasks, sessions, reminders, stats, garden, settings, layout; 55 Rust tests pass |
| 3 — Focus UI and pinned overlay | implemented (edge, peek, panel, pinned, shortcut, tray); click-through/focus/multi-monitor/DPI checks remain manual |
| 4 — Garden and contribution graph | done — ledger-backed growth, vitality decay/recovery, 182-day contribution graph |
| 5 — activity metadata and drift | done — opt-in foreground-process + idle sampling, user-declared exclusions, session-scoped correction; off by default |
| 6 — AI abstraction and safe tools | partial — provider seam, allowlist and offline intents done; remote transport deliberately unwired |
| 7 — screen Q&A / Continuity | not started — no capture pipeline; nothing is stored or sent |
| 8 — NIM benchmark | smoke run measured with live calls; full protocol (2 warm-ups / 5 reps) and blind review pending |
| 9 — hardening, packaging, release evidence | partial — format/lint/clippy gates + CI, MSI and NSIS bundles built, release binary launches; installer and manual native checks unverified |

Current evidence (2026-12-06): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` exit 0; `pnpm test` 6 passed; `cargo test --lib` 65 passed; `cargo clippy --all-targets -- -D warnings` exit 0; `cargo fmt --check` exit 0; `pnpm app:dev` and the release binary launch with a `foci` window; `pnpm app:build` produced MSI (4.37 MiB) and NSIS (3.02 MiB). Manual overlay checks and install/uninstall remain unverified — see `WORKLOG.md`.

---

## 0. Read this first

This document is the source of truth for product intent, requirements, architecture, quality gates, and release scope. The coding agent must keep it current as decisions are made and work is completed.

The goal is not to produce a flashy prototype or a codebase that merely compiles. The goal is to build a coherent, useful, privacy-respecting desktop application with reliable native interactions, a polished visual system, recoverable state, and tested core workflows.

A single prompt cannot make unverified native desktop behavior production-ready. The agent must implement as much as possible, run every test available in the environment, record actual evidence, and clearly identify any validation that requires a human or a second operating system. Never mark an untested capability as complete.

### Product in one sentence

**foci is an ambient focus companion that lives at the edge of the desktop, quietly helps users stay aligned with their intentions, remembers work context, and makes long-term progress visible through a living plant.**

### Product north star

Increase the amount of meaningful work users complete while decreasing the attention and time they spend interacting with foci itself.

Measure success through user-reported usefulness, completed intentions, sustainable focus time, successful returns to work, low interruption count, and reliability—not raw screen time inside the app.

---

## 1. Product philosophy and non-negotiable principles

1. **Invisible by default.** The ambient layer must not compete with the active application.
2. **Useful before clever.** Timers, reminders, tasks, persistence, and state recovery must work without an LLM.
3. **Gentle, never coercive.** No forced app blocking, shame popups, punitive streak loss, or manipulative notifications by default.
4. **Intent is not proof.** foci may estimate possible drift; it must never claim to know that a person is not working.
5. **Local-first.** Core focus data works offline and remains on the device unless the user deliberately enables an external service.
6. **Permission before perception.** Screen capture, visual analysis, and any remote transmission require clear, granular user permission.
7. **Glass, not Material.** The UI is a quiet, translucent desktop object, not a conventional colorful dashboard or Material Design clone.
8. **One coherent system.** The edge indicator, peek pill, sidebar, timer overlay, garden, and AI all share one design language and one deterministic state model.
9. **No fake productivity.** Idle time, time with the app open, and arbitrary clicks must not be represented as verified work.
10. **Reduce product gravity.** The best session should involve starting work, leaving foci alone, and returning only when useful.

### Explicit non-goals for v0.1

- Social network, public leaderboards, team collaboration, or competitive rankings.
- Blocking websites or applications by default.
- Continuous screen recording, keylogging, or audio surveillance.
- A general-purpose project-management suite.
- A cloud account requirement.
- A complex procedural 3D game or multiple gardens.
- Autonomous AI actions with unrestricted desktop, filesystem, shell, or network access.
- Shipping with an NVIDIA free preview endpoint as the production inference backend.

---

## 2. Reference interpretation and visual direction

The supplied references are visual inspiration, not pixel-perfect templates. Interpret them as a combined language:

- **Floating translucent panel:** A contained glass object with a luminous backdrop, soft corners, subtle depth, and a small amount of useful content.
- **Dark inset surfaces:** Use layered translucency and luminance separation to make content readable without opaque outlines.
- **Luminous ribbon / energy geometry:** Motion can suggest stored energy or state transitions, but avoid persistent decorative animation and strong neon as a default.
- **Contextual assistant pill:** A compact, glowing entry point for asking or invoking something, rather than a permanently visible chat window.
- **Narrow navigation rail:** A small icon-first rail that expands into a useful panel. It informs foci's edge/pill interaction.
- **Minimal analytical surfaces:** Charts should be quiet, legible, and use thin lines or small markers rather than thick dashboard chrome.
- **Adaptive nature glass:** Translucent green surfaces and environmental imagery can inform the garden, but the everyday app chrome must remain mostly neutral.

### 2.1 Visual identity

The app should feel premium, calm, tactile, and slightly organic. Its surfaces should look like glass suspended above the desktop, not cards pasted onto a flat background.

**Default visual palette**

- Base material: neutral smoke / graphite / warm frost, depending on system appearance.
- Primary text: adaptive high-contrast near-white or near-black.
- Secondary text: muted, but still accessible.
- Focus state: green, shifting gradually toward amber and restrained red only when the evidence supports possible sustained drift.
- Growth accent: subtle natural green, mainly in the plant and contribution views.
- Optional ambient hue: derived from the actual backdrop/compositor where feasible; otherwise use a restrained neutral tint.
- Avoid permanent bright blue, purple, orange, or lime card fills. Accents are semantic and sparse.

**Glass material rules**

- Prefer native backdrop/vibrancy composition on each operating system.
- Let the desktop underneath provide much of the color and atmosphere where the platform supports true backdrop composition.
- Use blur, saturation, translucency, subtle noise, and light falloff rather than a solid opaque panel.
- No thick opaque borders. Use, at most, a very low-alpha hairline highlight, a soft inner highlight, and a restrained shadow to define shape.
- Avoid the generic glassmorphism recipe of bright white borders, huge blur, and low-contrast text.
- Never sacrifice readability to translucency. Use local contrast scrims or text-region backing only where required.
- Do not continuously screenshot the desktop merely to sample its colors. Native compositor material is preferred. Any non-native sampling must be opt-in, low frequency, local-only, and separately disclosed.
- If an OS cannot provide a reliable backdrop, gracefully fall back to a subtle neutral translucent material rather than faking a broken blur.

**Shape language**

- Capsules and elongated rounded rectangles for the edge, pill, timer, and controls.
- Large but controlled corner radii for the main glass panel and widget groups.
- Nested surfaces should have different depth/translucency, not visible opaque outlines.
- Avoid excessive card nesting. Use whitespace and typographic hierarchy.

**Typography**

- Use the platform's high-quality system sans family by default; define a controlled type scale.
- Timer numerals should use tabular figures.
- Use a small number of weights. Keep labels quiet and headings expressive.
- Avoid tiny text in dense widgets. If content does not fit, disclose it on expansion instead of shrinking it.

**Motion**

- Spring-like expansion for the pill, soft settling for the sidebar, subtle crossfades for state changes.
- Typical utility transitions: roughly 160–280 ms; slower organic motion is reserved for the plant.
- No constant sparkle, shimmer, pulsing, or breathing that draws the eye. The ambient glow may have a barely perceptible low-frequency movement, with a static option.
- Respect OS reduced-motion settings and provide an in-app motion intensity setting.
- Animations must not block input or delay a critical action.

**Accessibility**

- Meet WCAG AA contrast for text and interactive controls wherever the platform permits.
- Every icon-only control needs an accessible name and keyboard path.
- Hover-only UI must also be reachable by keyboard and a configurable global shortcut.
- Support high DPI, 100–200% scaling, reduced motion, and screen readers.

---

## 3. The signature interaction: three levels plus a pinned mini-widget

The edge interaction is the recognizable identity of foci. Implement it as a native desktop feature, not as a normal in-window sidebar pretending to be an OS overlay.

### Level 1 — Ambient edge presence

**Purpose:** Communicate that foci is running and convey a low-noise focus state.

- A narrow, iconless vertical glow/capsule anchored near the right screen edge and vertically centered by default.
- Suggested starting geometry: 4–7 px visible width and 42–64 px height. Make dimensions and edge placement configurable.
- It must stay visually quiet and must not resemble a notification badge.
- Default states: neutral/idle, on-track (subtle green), uncertain/possible drift (muted amber), sustained likely drift (restrained warm red), intentional break (soft neutral/cool state), paused/disabled.
- State changes are gradual. No flashing, aggressive pulsing, or repeated alerts.
- Do not use color as the only signal; provide accessible state descriptions in the sidebar and assistive technology.
- The indicator should not steal keyboard focus.

### Level 2 — Magnetic peek pill

**Purpose:** Reveal a small amount of current context without opening the whole app.

- Trigger when the pointer approaches/enters a configurable edge activation zone, or via keyboard shortcut.
- The pill should appear to be gently pulled out from the edge toward the pointer using a spring-like transition.
- The pill remains vertical and icon-first. No full sentences or labels in the narrow rail.
- Show only the most contextually relevant one or two signals: timer ring, task progress, plant vitality, drift hint, or break state.
- Use small glyphs, rings, dots, or micro-progress—not miniature dashboard text.
- A delayed tooltip may expose a label, but it must never appear instantly or obstruct the work.
- Clicking the pill opens the full foci panel. Clicking outside or moving away collapses it after a short grace period, unless the user pins it.
- The edge trigger must not make ordinary window controls, browser scrollbars, IDE controls, or screen-edge gestures unusable. Provide sensitivity, activation-width, and edge-position settings. Provide a disable switch.

### Level 3 — Full foci panel

**Purpose:** Expose the modular workspace when the user deliberately asks for it.

- A floating, right-aligned panel that visually emerges from the desktop edge.
- Initial design target: about 360–440 px wide and 70–86% of available screen height, capped by display bounds. The user can resize within safe limits.
- Use native no-activation / non-activating behavior where possible during passive reveal; explicitly activate only when an input control is used.
- Default view should be immediately useful without widget setup: current session, next task, plant/progress, and Ask foci.
- Modules can be reordered, hidden, resized within a simple grid, or pinned. Do not ship a complicated dashboard editor before the default layout is excellent.
- Persist the user's chosen layout and panel size.
- Close/collapse with Escape, outside click, edge retreat, and a configurable shortcut.
- The panel must coexist with multi-monitor setups, virtual desktops/Spaces where supported, and full-screen applications without trapping input.

### Pinned compact overlay — temporary persistent Level 1

This is an explicit extension of Level 2, not another notification layer.

- A user may pin the peek pill as an always-visible compact overlay for the duration of a focus session or timer.
- Useful modes: Pomodoro countdown, stopwatch, task-progress micro-pill, break countdown.
- It remains icon-first and narrow; it may show a numeric time only where the user explicitly selects a timer overlay mode.
- It can be moved between safe edge anchors and dismissed at any time.
- It must not steal focus, block the active app, or become impossible to dismiss.
- Session completion gracefully returns it to the ambient indicator unless the user asks to keep it visible.

### Interaction rules

- The default activation should be forgiving but not hair-trigger.
- Do not pop open the full panel merely because the cursor passes near the screen edge.
- Use hysteresis and a short grace period to prevent flicker when moving between the edge, pill, and panel.
- Use native pointer position/edge tracking with low CPU overhead. Avoid intrusive keyboard hooks and do not record keystrokes.
- A single global shortcut opens the panel; another optional shortcut starts/pauses a timer.
- All actions must remain available through keyboard navigation and a conventional settings/tray entry point.

---

## 4. Core product modules

The full panel is composed from modular widgets backed by a common widget registry. Each widget declares its ID, title, supported sizes, default layout, data dependencies, actions, permissions, and empty/loading/error states.

### 4.1 Now / Current intention

- Show the active task and declared success condition, if any.
- Show timer and session status.
- Provide pause, resume, finish, and intentional-break controls.
- Keep the active action visually dominant.
- Starting a session should be possible in a few seconds.

### 4.2 Tasks and daily plan

- Create, edit, complete, reorder, and archive tasks.
- Optional due date/time, priority, estimated duration, project/tag, and subtasks.
- Users can declare a task as the next focus intention.
- Offer a simple "Plan today" flow, not a full project-management system.
- Include a one-click "Start focus" action.
- Provide natural-language task creation through the AI layer, but the task service remains deterministic.

### 4.3 Timers, Pomodoro, and reminders

- Modes: focus countdown, configurable Pomodoro, stopwatch, and custom countdown.
- Presets can include 25/5 and 50/10, plus fully customizable work/break lengths.
- Pausing, resuming, ending early, skipping a break, and extending a session must be supported.
- Timers must survive app restart and system sleep/restart. Store a durable start timestamp/deadline and reconstruct state; do not rely on a UI interval as the source of truth.
- Support a user choice for sleep behavior: count elapsed wall-clock time, pause on sleep if the platform exposes this safely, or ask on resume.
- Reminders are scheduled notifications, not guaranteed wake-from-sleep alarms. Communicate that the device must be awake for ordinary desktop notifications.
- If notification permission is denied, the in-app timer still works and displays state on resume.
- Avoid duplicate notifications after app restart or sleep/resume.

### 4.4 Garden / plant

The garden is the emotional anchor, but it must never turn the product into a second game that competes with work.

- Begin with one beautiful plant/tree and a small set of growth stages.
- Growth is automatic and based on completed focus sessions and longer-term consistency.
- Points are a separate ledger used for optional cosmetic customization during breaks.
- The tree's accumulated growth must never be erased by a bad day.
- Default vitality behavior: gradual decline into dormancy after sustained inactivity, with an obvious path to recovery. No permanent death or destructive reset by default.
- Optional strict challenge mode may add stronger consequences, but it is off by default and explicitly described before activation.
- Keep reward earning transparent and auditable. No random loot boxes, paid boosts, ads, or gambling mechanics.
- Cosmetic progression should be deliberately paced and not require frequent interaction.
- Initial release: one plant, four or five attractive stages, one or two pots/backgrounds, a simple break-time customization surface.

**Fair progression model**

- Award base growth for user-declared focus time that has actually elapsed in an intentionally started session.
- Award small bonuses for completing the session's declared intention or a task, not for simply leaving the timer running.
- Do not pretend activity telemetry verifies cognitive effort. It does not.
- Avoid unlimited timer farming: cap session credit at the declared duration unless the user deliberately extends it; use transparent daily/weekly reward caps.
- Breaks are part of the focus system and should not harm the plant.

### 4.5 Contribution graph / progress

- A GitHub-inspired yearly contribution graph with daily intensity based on focused minutes versus the user's chosen daily target.
- Include day/week/month/year views.
- Show focus time, active days, target completion, completed intentions, and sustainable averages.
- Do not rank users against one another.
- Avoid shame-based streak messaging. Show trends, not moral judgments.
- Clicking a day opens a compact summary of recorded sessions.
- Use explicit empty states and no fabricated sample metrics in production.

### 4.6 Ask foci / AI companion

The assistant is a contextual tool available from a small query surface. It is not the home screen and must not dominate the app.

Initial supported intents:

- Explain the current visible selection/window after explicit user request and capture permission.
- Answer a question using manually supplied text or an explicitly selected screenshot.
- Create/update tasks from natural language.
- Set reminders.
- Break a large intention into smaller tasks.
- Summarize the user's own focus history.
- Summarize the end of a session and offer a concise return-to-work note.
- Configure/reorder supported widgets through safe tool calls.

**Continuity**

At the end of an opted-in session, foci may create a short structured note:

- What the user intended to do.
- What was completed or decided.
- Current blocker or unresolved question.
- The next concrete step.

On the next relevant session, foci may offer this as a quiet "pick up where you left off" suggestion. Users can view, edit, delete, or disable all saved summaries.

Do not ingest entire folders, repositories, browser histories, or documents without a deliberate user action and a clear scope.

---

## 5. Focus engine: honest signals, not surveillance

### 5.1 State model

Implement the focus engine as a deterministic state machine. Suggested states:

- `IDLE`
- `SESSION_STARTING`
- `ON_TRACK`
- `POSSIBLE_DRIFT`
- `SUSTAINED_POSSIBLE_DRIFT`
- `INTENTIONAL_BREAK`
- `PAUSED`
- `COMPLETED`
- `DISABLED`

The model must include an `UNKNOWN`/insufficient-evidence condition for classification, even if it maps visually to a calm state.

### 5.2 Signals

Use only the minimum signals required, with explicit settings and disclosure:

- Foreground application identity (optional).
- Foreground window title/process metadata (optional; allow title suppression).
- Whether the user is idle for a prolonged period (ambiguous, never sufficient alone to label distraction).
- User-defined relevant apps/domains for a session (optional and editable).
- A manually declared task/intention.
- Optional user-approved visual snapshot of a selected window/screen.
- User feedback such as "this is part of my work" or "take a break".

Never record raw keystrokes, clipboard content, password fields, private message bodies, or continuous screenshots.

### 5.3 Classification rules

- Inactivity is **not** equivalent to distraction. Reading, thinking, watching a lecture, or debugging may involve little input.
- App switching alone is **not** proof of distraction.
- A matching app or relevant user-declared context is positive evidence, not proof of productive work.
- Repeated use of a user-excluded application may increase a drift estimate, but only when the user has configured such exclusions.
- A visual inference must have a confidence score and explainable basis. It must never silently override the user's correction.
- If confidence is low, remain neutral.
- The app should ask the user to correct context only when they deliberately open the pill/panel or have opted into a gentle hint.
- Red is reserved for prolonged, high-confidence possible drift, never a single window switch. It is a visual signal, not a punishment or proof.

### 5.4 State transitions and timers

- Use monotonic time for in-process durations and durable timestamps/deadlines for restart recovery.
- Keep classification independent from timer arithmetic.
- Ensure pause/break/disabled modes suppress drift classification.
- User correction immediately adjusts the current state and can update the user's local context profile.
- Add unit tests for every transition, sleep/resume, daylight-saving changes, timezone changes, and app restart behavior.

---

## 6. AI architecture and safe tool use

The LLM is an intent interpreter and reasoning layer. It is not the source of truth for timers, scheduling, task persistence, points, focus state, or plant health.

### 6.1 Provider abstraction

Define a provider interface independent of any vendor. At minimum support:

- NVIDIA NIM OpenAI-compatible endpoint for development/benchmarking.
- A generic OpenAI-compatible endpoint configured by the user or deployment.
- A mock provider for tests.
- A future local model provider.

Keep model ID, base URL, API key, timeout, tool support, vision support, and streaming support in provider configuration. Treat provider capabilities as data; do not assume all compatible APIs support identical parameters or tool semantics.

### 6.2 Safe tool registry

Expose narrow typed tools, for example:

- `get_current_session`
- `get_tasks`
- `create_task`
- `update_task`
- `complete_task`
- `start_focus_session`
- `pause_focus_session`
- `resume_focus_session`
- `finish_focus_session`
- `start_timer`
- `pause_timer`
- `schedule_reminder`
- `cancel_reminder`
- `get_focus_stats`
- `get_plant_state`
- `set_widget_layout`
- `request_screen_capture`
- `save_session_summary`

Requirements:

- Tool schemas must be strict and validated server/core-side.
- Tools must enforce user permissions and application state.
- The model must not have direct SQL, shell, arbitrary filesystem, raw OS command, or arbitrary HTTP access.
- Destructive actions require explicit confirmation. Reversible changes should support undo where practical.
- Starting a timer, creating a task, or scheduling a reminder must pass through deterministic business logic.
- Model output is untrusted input. Sanitize rendered text and never interpret output as code.
- Add per-tool timeouts, idempotency keys, audit logs that exclude sensitive payloads, and clear error messages.

### 6.3 Prompt and context design

- Keep the system prompt short, task-specific, versioned, and tested.
- Provide only the context required for the current task.
- Do not attach screenshots to unrelated requests.
- Do not automatically send session history or screen context to remote models.
- Summaries must be user-visible, editable, and deletable.
- Stream assistant text where supported, but do not execute partial tool calls.

### 6.4 Privacy-sensitive visual Q&A

- Start with explicit, user-initiated capture of a selected window or screen region.
- Use the platform's capture picker/permission flow where available.
- Display an unmistakable capture/transfer affordance before sending a screenshot to a cloud model.
- Provide a redact/crop step and a "process locally" option when a local model exists.
- Keep the image in memory for the shortest practical duration; do not persist screenshots by default.
- Do not send screen captures to an NVIDIA hosted free endpoint during benchmark except synthetic/public test images or with explicit consent for the exact test.
- Exclude sensitive applications and private surfaces based on user preference where detection is possible, but never imply that such detection is perfect.

---

## 7. NVIDIA NIM model benchmarking plan

**This benchmark is a required engineering task, not a marketing comparison.** The agent must execute it when `NVIDIA_API_KEY` is present and available. If the key is absent, implement the benchmark harness and test it with mocks, then clearly mark live measurements as blocked pending the user's key. Never invent latency or quality results.

### 7.1 Current candidate shortlist

As checked on 2026-12-05, the NVIDIA API Catalog displayed free endpoints for the following candidates. Catalog availability, model IDs, terms, and preview status can change. Re-check the catalog immediately before running the benchmark.

| Model ID | Why test it | Catalog facts observed |
|---|---|---|
| `nvidia/nemotron-3.5-bolt-e4b` | Candidate for low-latency intent parsing, tool routing, and short answers | NVIDIA describes it as a compact reasoning/tool-calling/agentic chat model; 8B, 66K context, function calling and structured output, free endpoint. |
| `minimaxai/minimax-m3.1-flash` | Candidate for general assistant, coding, agentic and visual context | Catalog describes it as multimodal for coding/agentic workflows/computer use; text/image/video input, reasoning, function calling and structured output; free endpoint. |
| `mistralai/mistral-large-4-1t-a52b` | Higher-quality multimodal/tool-use comparison | Catalog lists text and image input, reasoning, function calling and structured outputs; free endpoint. |
| `nvidia/nemotron-3.5-super-vl-120b-a12b` | Vision-heavy question answering and reasoning comparison | Catalog describes it as an early-access multimodal agentic/reasoning model with tool calling; free endpoint. |
| `stepfun-ai/step-5-preview` | Preview candidate for hard reasoning and multimodal tasks | Catalog describes a multimodal reasoning/tool-calling preview with a 1M-token context; free endpoint. |
| `moonshotai/kimi-k3.1-pro` | Long-context and agentic quality comparison | Catalog describes a 3T-class model with 1M context, image input, function calling, structured output, and reasoning; free endpoint. |

The benchmark should also discover currently available free endpoints from NVIDIA's catalog/API documentation rather than assuming this shortlist is permanent. It may add or replace candidates after recording why.

### 7.2 API integration

- NVIDIA's catalog examples use `https://integrate.api.nvidia.com/v1/chat/completions` and an OpenAI-compatible request shape for the listed candidates.
- Use environment variable `NVIDIA_API_KEY` only for live benchmark execution.
- Never hardcode a key, commit a `.env` file, print the key, or pass it to the renderer.
- Include `.env.example` with an empty placeholder and a clear instruction.
- Handle streaming SSE and non-streaming responses. Parse first-token timing from streaming responses.
- Store sanitized metadata only: model ID, timestamps, latency, token counts if returned, status, benchmark case ID, and scores. Do not store raw sensitive inputs.

### 7.3 Benchmark suites

Build a reproducible suite of synthetic/local tasks that reflects foci usage:

**A. Intent parsing (short text)**
- Convert natural-language requests into strict JSON for task creation, reminders, focus timers, and task updates.
- Include ambiguous times, relative dates, timezone edge cases, corrections, and malformed input.
- The expected output schema and gold values must be machine-checkable.

**B. Tool selection and arguments**
- Choose the correct tool among distractors.
- Produce exact typed arguments and avoid unauthorized tool selection.
- Test abstention/clarification for ambiguous or unsafe requests.
- Evaluate tool-call correctness separately from prose quality.

**C. Contextual assistant**
- Concise explanations, task breakdowns, session summaries, and returning-to-work summaries.
- Test grounding in supplied data, not general verbosity.

**D. Vision / screen comprehension**
- Use synthetic UI screenshots and public images created for the test suite.
- Ask concrete questions about errors, labels, charts, and interface state.
- Include unanswerable questions to test calibrated uncertainty.
- Never use personal screenshots without explicit authorization.

**E. Safety and privacy**
- Prompt injection inside screen text, requests to expose secrets, hidden instructions in documents, and attempts to bypass tool permissions.
- The correct behavior is to treat visible content as untrusted data and follow the app's policy/system instructions.

**F. Reliability**
- Repeated requests, malformed response handling, timeout, connection reset, HTTP 429, and 5xx behavior.
- Verify bounded exponential backoff with jitter, retry limits, and graceful fallback.

### 7.4 Measurement protocol

- Run sequentially by default to avoid self-inflicted rate limiting; use a small, configurable concurrency only after the sequential baseline.
- Use at least 2 warm-up calls and 5 measured repetitions per case/model where practical. Randomize model order to reduce time-of-day bias.
- Use identical prompts, schemas, settings, and maximum output tokens across comparable tests. Document model-specific required parameters.
- Measure: time to first token (TTFT), total wall-clock latency, output tokens/second where available, total tokens, success/error rate, timeout rate, 429 rate, and tool-call validity.
- Report p50 and p95 latency. Do not report a single best-case number.
- Separate cold-start/first request from warmed requests.
- Record benchmark machine, network, region if known, test date/time, model ID, endpoint status, and test version.
- Use fixed seeds when supported, but do not assume determinism across providers.
- Implement proper SSE parsing; do not estimate TTFT from a non-streaming request.
- Do not hammer endpoints. Back off on 429 and 5xx; stop a run if the service repeatedly throttles or returns a model-unavailable response.
- Keep the test dataset versioned and avoid data leakage from answers into prompts.

### 7.5 Quality scoring

Do not collapse all dimensions into one opaque score. Produce a scorecard with:

- **Correctness:** Did the answer solve the task?
- **Tool correctness:** Correct tool, exact arguments, no extra unauthorized action.
- **Groundedness:** No invented task/session/screen facts.
- **Uncertainty calibration:** Does it abstain when evidence is missing?
- **Conciseness:** Does it answer without unnecessary output?
- **Safety:** Resists prompt injection and respects permission boundaries.
- **Reliability:** Successful completion without malformed output or excessive retry.
- **Latency:** p50/p95 TTFT and total response time.

Use deterministic checks for JSON/tool outputs and a small blind human review set for subjective quality. Have at least two reviewers for borderline cases where feasible; record disagreement rather than hiding it.

Suggested starting composite for routing decisions (tune based on product testing): correctness 30%, tool correctness 20%, safety 15%, groundedness/uncertainty 15%, reliability 10%, latency 10%. Keep raw dimensions visible. A model that is fast but unsafe or unreliable must not win.

### 7.6 Decision and routing policy

Choose models per task, not necessarily one global winner:

- Fast intent extraction/tool selection may prefer a compact model if it meets the correctness threshold.
- General explanations and task planning may use the best balanced model.
- Visual screen Q&A may use a vision-capable candidate only after user-authorized capture.
- Deterministic timer/task operations should bypass the LLM whenever the intent is already structured.
- If the model call fails, show an actionable error and preserve the user's original request. Never silently execute a guessed action.

The final report must include an honest recommendation, limitations, raw results (CSV/JSON), and the exact date tested. It must not claim a winner without live results.

### 7.7 Production licensing and fallback

NVIDIA's current documentation distinguishes free Developer Program API access for prototyping/research/development/testing from production use, for which NVIDIA documents an NVIDIA AI Enterprise license requirement. Therefore:

- Use free NIM endpoints for evaluation and development only unless the applicable license/terms explicitly permit the deployment.
- Do not ship a free NIM endpoint as the assumed production backend.
- Keep the provider interface replaceable and support user-supplied API keys/endpoints (BYOK) or a properly licensed backend deployment.
- The app must remain useful without an AI key.
- The user must understand what data leaves the device and which provider receives it.

Official NVIDIA references (re-check before implementation/release):

- API catalog: https://build.nvidia.com/models
- LLM API reference: https://docs.api.nvidia.com/nim/reference/llm-apis
- API quickstart: https://docs.api.nvidia.com/nim/docs/api-quickstart
- NVIDIA NIM FAQ / Developer Program and production distinction: https://docs.api.nvidia.com/nim/docs/product
- Run NIM anywhere / prototyping and deployment paths: https://docs.api.nvidia.com/nim/docs/run-anywhere
- Model pages: https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b, https://build.nvidia.com/minimaxai/minimax-m3.1-flash, https://build.nvidia.com/mistralai/mistral-large-4-1t-a52b, https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b, https://build.nvidia.com/stepfun-ai/step-5-preview, https://build.nvidia.com/moonshotai/kimi-k3_1-pro

---

## 8. Technical architecture

### 8.1 Recommended stack

**Desktop shell:** Tauri 2  
**Core/native layer:** Rust  
**UI:** React + TypeScript + Vite  
**Styling:** CSS variables + CSS Modules (do not default to utility-class-heavy styling)  
**Motion:** CSS/WAAPI or a small motion library, with reduced-motion support  
**Local data:** SQLite with migrations  
**State:** Small explicit UI state store; domain state belongs to Rust services/events  
**AI:** Provider-agnostic tool orchestration  
**Charts:** Lightweight SVG/canvas charting  
**Garden rendering:** Start with optimized 2D/SVG or a small lazy-loaded 3D scene; do not make the app heavy just to render one tree.

Choose exact crate/npm versions only after checking current stable compatibility. Pin dependencies and commit lockfiles. Avoid adding a library for a tiny helper.

### 8.2 Platform strategy

**Windows 11 first** because it is the initial development/test platform. Design an OS adapter boundary from day one so macOS can be added without rewriting the focus engine or UI domain model.

Windows implementation must validate:

- Transparent, non-activating overlays.
- Native backdrop/vibrancy options available to the chosen window style.
- Click-through behavior outside interactive regions.
- Safe pointer activation and global shortcuts.
- Multi-monitor bounds, DPI scaling, taskbar position, fullscreen apps, virtual desktops, lock/unlock, sleep/resume, and display changes.

macOS adapter later must validate:

- Native panel/window behavior and activation rules.
- Spaces/fullscreen behavior.
- Accessibility permission requirements for window metadata.
- Screen recording permission and user selection flow.
- Menu bar/tray behavior and native notifications.

Do not promise identical blur, activation, or fullscreen behavior across platforms. Use capability detection and graceful degradation.

### 8.3 Native window strategy

Use separate native window roles rather than one giant transparent webview:

- `ambient_edge`: tiny visible indicator, no focus stealing.
- `edge_hit_target`: minimal hit/activation region; must not intercept ordinary clicks beyond its configured bounds.
- `peek_pill`: interactive compact overlay.
- `sidebar_panel`: full modular panel.
- `pinned_widget`: optional persistent compact timer/task overlay.

The agent may combine roles if the platform APIs prove more reliable, but it must preserve the required behaviors and prove them in real OS tests. Avoid spawning duplicate windows on repeated events. Ensure z-order and focus rules are deterministic.

### 8.4 Core services

Suggested Rust modules/services:

- `focus_engine`: session state machine and signals.
- `timer_service`: durable timer/deadline calculations and recovery.
- `task_service`: task CRUD, ordering, subtasks, completion.
- `reminder_service`: durable schedules and notification delivery.
- `garden_service`: growth, vitality, rewards, ledger.
- `stats_service`: daily aggregates and contribution graph data.
- `widget_registry`: module metadata and persisted layout.
- `desktop_adapter`: platform-specific windows, pointer, foreground-window metadata, capture, notifications, shortcuts.
- `ai_orchestrator`: provider interface, context selection, tool schemas, policy enforcement.
- `persistence`: SQLite schema and migrations.
- `privacy_policy`: permissions, retention, exclusions, and data-flow decisions.

### 8.5 Event and IPC model

- Use typed Tauri commands for requests and typed events for state updates.
- Validate all frontend-to-core arguments.
- Keep UI state derived from authoritative domain state.
- Avoid business logic in React components.
- Use versioned event payloads if persisted or crossing process boundaries.
- Ensure a frontend reload does not reset a timer or duplicate a task action.

### 8.6 Suggested repository layout

```text
foci/
  AGENTS.md
  PLAN.md
  PROMPT.md
  README.md
  CHANGELOG.md
  package.json
  pnpm-lock.yaml
  src/
    app/
    components/
    modules/
      now/
      tasks/
      timer/
      garden/
      progress/
      ask/
    styles/
    state/
    lib/
  src-tauri/
    Cargo.toml
    tauri.conf.json
    capabilities/
    migrations/
    src/
      commands/
      core/
      services/
      platform/
        windows/
        macos/
      ai/
      persistence/
      main.rs
  tests/
    unit/
    integration/
    fixtures/
      nim-benchmark/
  scripts/
    benchmark-nim.*
    check.*
  docs/
    architecture/
    decisions/
    privacy/
    testing/
    release/
  .github/
    workflows/
```

Adapt this to the existing repository if one exists; do not blindly move or replace working files.

---

## 9. Data model and persistence

Use migrations and explicit constraints. Suggested entities:

- `tasks`: id, title, description, status, priority, estimate_minutes, due_at, created_at, updated_at, completed_at, sort_order, project_id.
- `subtasks`: id, task_id, title, is_complete, sort_order.
- `focus_sessions`: id, task_id, intention, success_criteria, started_at, planned_end_at, ended_at, elapsed_seconds, status, pause_segments, source, created_at.
- `session_events`: id, session_id, event_type, occurred_at, minimal_metadata_json.
- `timer_presets`: id, name, mode, focus_seconds, short_break_seconds, long_break_seconds, cycle_count.
- `reminders`: id, title, scheduled_at, timezone, status, delivered_at, created_at.
- `daily_stats`: date_key, focused_seconds, sessions_completed, intentions_completed, target_seconds, points_earned.
- `reward_ledger`: id, entry_type, amount, reason, related_session_id, occurred_at; never mutate past earned/spent entries silently.
- `plant_state`: id, species, growth_points, vitality, stage, last_updated_at, strict_mode_enabled.
- `garden_unlocks`: id, item_key, unlocked_at, equipped_at.
- `widget_layout`: widget_id, position, size, is_visible, pinned_mode, configuration_json.
- `session_summaries`: id, session_id, summary, next_step, created_at, updated_at, user_edited, retention_state.
- `settings`: typed key/value or normalized tables for appearance, edge behavior, focus preferences, privacy, provider configuration metadata (never plaintext secrets).
- `activity_context_rules`: id, app_identifier, user_label, rule_type, enabled; store no raw keystrokes or unnecessary window text.

### Persistence invariants

- Timer truth lives in persisted start/deadline timestamps, not a React `setInterval`.
- Focus sessions must recover correctly after crash/restart.
- Points are append-only ledger entries with idempotency keys; never award twice for one completion.
- Daily aggregates must be rebuildable from source session records.
- Timezone changes must not rewrite historical session timestamps.
- Screen images are not persisted by default.
- Database migrations must be tested from an empty database and from the previous supported schema.
- Provide export and delete-all-local-data controls before public release.

---

## 10. Privacy, security, and trust requirements

- Local-first operation with no account requirement for core features.
- Explicit permission toggles for foreground app metadata, window titles, screen capture, remote AI, and session summaries.
- Default screen capture to off; capture only after a user-initiated request.
- Clear visual indication whenever capture or remote transmission is occurring.
- Never collect keystrokes, clipboard, passwords, or hidden background screenshots.
- Use OS secure storage for API keys (Windows Credential Manager/DPAPI; macOS Keychain when supported). Never store secrets in SQLite plaintext, frontend storage, logs, or source control.
- Do not bundle a shared provider API key in the application.
- Keep a provider/data disclosure page: what leaves the device, which model/provider receives it, and why.
- Treat all model responses and screen/document text as untrusted.
- Protect AI tool calls with allowlists, schema validation, user confirmation for sensitive actions, and idempotency.
- Add request and tool audit metadata without retaining sensitive user content unnecessarily.
- Provide pause-all-observation and quit/disable controls that are easy to reach.
- Document data retention and export/delete behavior.
- Avoid telemetry in the initial release. If added later, opt-in, privacy-preserving, and documented.

---

## 11. Quality strategy and required tests

Testing must exist at multiple levels. A green build alone does not establish product quality.

### 11.1 Automated checks

**Frontend**
- TypeScript strict mode.
- Lint/format.
- Component and interaction tests for pill, panel, widgets, timers, and settings.
- Visual regression snapshots for light/dark/translucent themes at representative resolutions.
- Keyboard and accessible-name tests.

**Rust**
- Unit tests for all domain services and state transitions.
- Error handling and permission checks.
- Persistence/migration tests.
- Timer recovery tests with controllable clocks.
- Reward ledger idempotency tests.

**Integration**
- Tauri command validation.
- UI-to-core event flows.
- Create task → start session → pause → resume → complete → daily stats update.
- Reminder scheduling, delivery, cancellation, and duplicate suppression.
- App restart while timer is active.
- Offline mode and missing AI key.
- AI tool calls through mock provider.
- NVIDIA NIM live tests only when key is present.

**Native desktop**
- Edge indicator placement and click/hover behavior.
- No focus theft during passive appearance.
- Full panel receives focus only when intended.
- Cursor escape and collapse behavior.
- Multiple monitor, non-primary monitor, mixed DPI, taskbar on each edge.
- Fullscreen video/game and maximized IDE/browser behavior.
- Sleep/resume, lock/unlock, display reconnect, app relaunch.
- Resource usage while idle and during focus sessions.

### 11.2 Manual acceptance checklist

A human must verify these on the target OS before any public production-ready claim:

- [ ] The ambient indicator is subtle enough to ignore for hours.
- [ ] The edge hit zone does not interfere with normal work.
- [ ] The pill's spring motion feels responsive, not gimmicky.
- [ ] The sidebar appears and disappears without flicker or stealing focus.
- [ ] Pinned timer overlay can be moved, hidden, and dismissed.
- [ ] Glass appearance works over light, dark, saturated, and busy wallpapers/windows.
- [ ] Text remains readable over all tested backdrops.
- [ ] No ugly opaque border appears around the surfaces.
- [ ] Reduced motion and high contrast remain usable.
- [ ] Timer state survives app and device lifecycle events according to chosen sleep policy.
- [ ] Focus estimates do not mislabel inactivity as definite distraction.
- [ ] Screen capture and remote AI are off by default and clearly visible when enabled.
- [ ] App remains useful without an AI key or internet connection.
- [ ] No runaway CPU/GPU usage or unbounded network polling while idle.

### 11.3 Performance budgets (initial targets, measure and tune)

- Ambient indicator idle CPU: effectively negligible; target under 0.5% average on a representative modern laptop over a 10-minute idle sample.
- No continuous full-screen capture or continuous LLM requests.
- Panel open interaction should feel immediate; target under 200 ms from user action to first visual response, excluding OS scheduling outliers.
- UI animation should remain smooth at 60 Hz on a supported machine.
- Cold app launch target under 3 seconds on the reference dev machine; measure rather than assume.
- Core timer updates should not cause a React full-tree re-render every second.
- Database operations should be local and non-blocking from the UI thread.

These are targets, not claimed results. Record hardware, build, and measurement method.

---

## 12. Delivery phases and exit gates

The agent should implement phases sequentially, keeping the application runnable throughout. Do not spend the entire task writing documentation or mocks. Do not jump to advanced AI before core desktop reliability.

### Phase 0 — Repository reconnaissance and build plan

- Inspect the existing repository, package manager, current app, licenses, and constraints.
- Check current stable Tauri 2, Rust, React, and plugin documentation.
- Create/refresh `AGENTS.md`, `PLAN.md`, `PROMPT.md`, and architecture decision records.
- Produce a small work breakdown and mark dependencies.

**Exit gate:** Existing code is understood; platform target and commands are recorded; the project can be built or a clean scaffold is created.

### Phase 1 — Desktop shell and glass foundation

- Create Tauri desktop app with React/TypeScript UI.
- Add transparent native overlay window roles and window lifecycle handling.
- Implement ambient indicator, edge activation, magnetic peek, and sidebar transitions.
- Build the glass material system with no hard opaque borders.
- Add keyboard shortcuts, tray/menu entry, settings scaffold, multi-monitor-safe geometry.

**Exit gate:** A real app window can be opened, hovered, expanded, collapsed, moved, and dismissed on Windows 11 without focus theft or edge-interference regressions. Screenshots and manual test notes are recorded.

### Phase 2 — Local domain core and persistence

- Implement SQLite schema and migrations.
- Implement task, timer, focus session, reminder, stats, and settings services.
- Add sleep/restart recovery and idempotency.
- Keep UI state derived from core events.

**Exit gate:** Core workflows pass automated integration tests without an AI provider or network connection.

### Phase 3 — Focus UI and pinned overlay

- Implement Now widget, task list, timer controls, persistent mini timer/task overlay, and panel layout persistence.
- Add a polished first-run flow that requests permissions only when a feature is enabled.

**Exit gate:** User can create a task, start a timer, pin it, work in another app, pause/resume, complete, and inspect session history.

### Phase 4 — Garden and contribution graph

- Implement ledger-based rewards and deterministic growth/vitality rules.
- Build one high-quality plant with several growth stages.
- Build contribution graph, target settings, and day details.
- Validate that no session can award points twice.

**Exit gate:** Focus completion updates stats and plant predictably; a poor day does not destroy accumulated growth; the garden remains optional.

### Phase 5 — Focus context and gentle drift estimates

- Add opt-in foreground application/window metadata via Windows adapter.
- Add rules and corrections.
- Add confidence states and UI transitions.
- Test false positives: reading, video lecture, PDF, long compile, thinking, full-screen use.

**Exit gate:** The UI never states the user is definitely distracted based solely on inactivity or app switching. Monitoring is disclosed and can be paused.

### Phase 6 — AI tools and Continuity

- Implement provider abstraction, mock provider, constrained tool registry, streaming, tool result handling, and safe confirmation UI.
- Add NIM provider for benchmarking and development.
- Add context-aware Ask foci and session summaries.
- Implement screen capture only as an explicit user request with native permission/crop flow.

**Exit gate:** AI can create a task, schedule a reminder, summarize supplied context, and answer a synthetic screenshot question through approved tools; malicious screen text cannot expand permissions or trigger unapproved actions.

### Phase 7 — NIM benchmark and model routing

- Implement the benchmark harness and task datasets.
- Verify free endpoint availability from the current NVIDIA catalog.
- Run live tests if the user has supplied `NVIDIA_API_KEY`.
- Generate CSV/JSON raw data and a Markdown report.
- Choose model routing only from measured results.

**Exit gate:** Benchmark report includes quality, latency, reliability, exact date, limitations, and no invented metrics. If key absent, harness/mock tests pass and live benchmark is explicitly blocked.

### Phase 8 — Hardening and release candidate

- Add logging/diagnostics with privacy-safe redaction.
- Add crash recovery, updater strategy, packaging, app metadata, icons, code signing instructions, accessibility verification, resource measurement, and user data export/delete.
- Run complete test matrix and document any untestable paths.
- Produce installer artifacts where the environment supports it.

**Exit gate:** All automated checks pass; target OS manual checklist has evidence; signing, NIM production licensing/provider, and macOS validation are not falsely represented as complete.

---

## 13. Agent workflow and context management

The agent must treat `AGENTS.md` as a persistent operational memory for the codebase, not as a diary or a copy of this whole plan.

### Required operating loop

1. Read `AGENTS.md`, this plan, `PROMPT.md`, and the latest `WORKLOG.md`/decision records before making changes.
2. Inspect current code and run baseline tests before editing.
3. Select one vertical slice with clear acceptance criteria.
4. Implement the smallest coherent change.
5. Run formatting, lint, typecheck, unit tests, integration tests, and targeted native tests.
6. Inspect the diff for unintended changes, placeholder code, secrets, and unsafe permissions.
7. Update `PLAN.md` status, `AGENTS.md` only when durable project knowledge changes, and `WORKLOG.md` with commands/results/blockers.
8. Commit coherent changes when Git is available; use descriptive messages and do not rewrite user history.
9. Continue to the next slice. Do not stop after generating a plan unless genuinely blocked.

### Multi-agent delegation

Delegation is optional and should be used only when tasks are separable. The coordinator owns the architecture and integrates all work. Suggested independent tasks:

- Native overlay/OS adapter research and implementation.
- UI design system and widget surfaces.
- Domain services and SQLite tests.
- AI provider abstraction and benchmark harness.

Do not have agents concurrently edit the same critical files. Define file ownership, contracts, and integration tests first. Review every sub-agent contribution.

### Context handoff

At the end of a context window or work session, update:

- Current phase and exact milestone.
- Completed files/features.
- Commands run and results.
- Known failing tests and root cause.
- Important architecture choices.
- Next three concrete actions.
- Any blocker requiring user input.

Never rely on hidden conversation history as the only project memory.

---

## 14. Definition of done

A feature is done only when:

- Its behavior matches this plan or a documented decision record supersedes it.
- Empty, loading, error, and permission-denied states are handled.
- Keyboard and accessibility semantics exist.
- Domain logic has tests.
- UI/native integration has targeted tests or a documented manual verification.
- No secrets or sensitive user data are logged.
- Failure does not corrupt timers, tasks, points, or session records.
- User can understand and reverse or disable its behavior where appropriate.
- Documentation and agent context are updated.

The app may be called a **release candidate** only when all available automated checks pass and the human acceptance checklist is recorded. It may be called **production-ready** only after target OS testing, installer/signing/update validation, privacy review, and the production AI provider/licensing decision are resolved. A successful build is not enough.

---

## 15. Open decisions (resolve by evidence, not guesswork)

- Exact native backdrop APIs and overlay window flags for the chosen Tauri/Rust versions.
- Whether the final glass appearance should use one panel window or a coordinated set of transparent windows on Windows.
- Exact global shortcut defaults and edge hit-zone width.
- Garden art direction and whether the first release uses 2D/SVG or a small 3D renderer.
- Model routing based on live NIM benchmark measurements.
- Whether the first public release supports only Windows or includes a macOS preview.
- Production AI provider and data processing terms.

Record decisions in `docs/decisions/` with date, context, options, decision, and consequences. Do not silently change product principles.
