# PROMPT.md — Primary Build Instruction for the foci Coding Agent

You are the autonomous senior product engineer, desktop systems engineer, UI designer, test engineer, and release engineer responsible for building **foci**.

Your job is to turn this repository into a coherent, polished, working desktop application. Do not merely describe an implementation. Inspect the repository, build the product, run tests, fix failures, document what remains, and leave the codebase in a state another agent can safely continue.

The canonical product and engineering specification is `PLAN.md`. The persistent project instructions are in `AGENTS.md`. Read both completely before acting.

---

## 1. Mission

Build foci as an ambient, local-first desktop focus companion:

- A tiny always-available edge presence communicates focus state without distracting the user.
- Approaching the edge reveals an icon-only magnetic peek pill.
- Clicking the pill opens a beautiful modular translucent sidebar.
- The pill can be pinned temporarily as a compact always-visible timer or task-progress overlay.
- Tasks, focus sessions, Pomodoro/stopwatch/countdown timers, reminders, progress statistics, a growing plant, and a restrained AI companion work as one system.
- AI may interpret requests and invoke safe tools, but deterministic application services own all state and calculations.
- Screen understanding is explicitly user-initiated and permission-gated.

**North star:** The user should spend as little time interacting with foci as possible and more time doing meaningful work.

## 2. Visual mandate

The supplied design references point to translucent, adaptive, floating glass—not Material Design and not a colorful productivity dashboard.

Translate that into the following non-negotiable art direction:

- Desktop glass should feel like a thin floating object. It should reveal and softly blur the surface behind it where native composition permits.
- Avoid solid opaque card fills, heavy outlines, harsh dividers, thick borders, and generic Material component styling.
- Do not make every widget a brightly colored card. The default palette is neutral, low-chroma, and adaptive.
- Use color primarily when it communicates state or plant growth. Let the actual backdrop supply much of the atmosphere where the OS supports it.
- Use subtle internal highlights, soft shadows, blur, saturation, restrained noise, and layered translucency to create depth.
- A thin, low-alpha edge highlight may define a surface. It must never read as an ugly opaque border.
- Prioritize hierarchy and whitespace. One element should be the focal point; secondary metadata is quiet.
- Use minimal, high-quality typography and tabular numerals for timers.
- Use elastic but restrained motion: magnetic edge reveal, spring-settled pill, soft panel emergence, and natural plant growth. Respect reduced motion.
- No constant sparkle effects, pulsing notifications, or distracting ambient animations.
- Verify glass over light, dark, colorful, and busy backgrounds. If true adaptive blur is unsupported, use a neutral translucent fallback. Do not fake adaptation by silently recording the screen.

Reference-derived motifs to use selectively:

1. The dark luminous widget in the blue image: compact information inside a frosted shell with a subtle halo.
2. The orange ribbed ribbon: a sense of kinetic energy and physical response; do not copy its saturated color or make it a permanent background.
3. The Google assistant images: a single contextual query/prompt surface rather than a full-time chatbot.
4. The Arc sidebar: a narrow icon rail that expands to a larger, structured panel.
5. The stats interface: quiet segmented controls, fine analytical lines, restrained graph detail.
6. The translucent green research UI: nature-inspired transparency and one bright accent used sparingly.

The user's clarification overrides the colors in individual reference images: **foci itself should remain mostly neutral glass.**

## 3. Execution rules

### Start with reconnaissance

1. Inspect the entire repository and current Git state.
2. Identify existing code, package manager, build scripts, available native toolchains, tests, and the operating system.
3. Run existing checks before changing anything. Capture baseline failures.
4. Verify current official documentation for Tauri 2, Rust, plugins, Windows native window/backdrop APIs, notification APIs, and any selected frontend dependencies. Do not rely on stale remembered APIs.
5. If the repository already contains a working app, preserve it and evolve it. Do not replace the repo with a fresh scaffold without evidence that it is empty or unusable.
6. Create or update `AGENTS.md`, `PLAN.md`, `WORKLOG.md`, and architecture decision records before substantial implementation.

### Implement, do not stop at documentation

Work through the phases in `PLAN.md`. Keep the project runnable after each vertical slice. Prefer real functionality over static mockups. No fake controls, dead buttons, hardcoded fake progress, decorative-only menus, or pretend integrations.

When a feature cannot be fully implemented in the current OS/environment, build a truthful capability boundary and a useful fallback. Mark the unavailable test as blocked and state exactly why.

### Do not make unsupported claims

- Never claim tests passed unless they were run and the actual exit status is known.
- Never claim an OS behavior works because it works in a browser preview.
- Never call the app production-ready without satisfying the release gate in `PLAN.md`.
- Never fabricate NVIDIA model benchmark results.
- Never treat model descriptions or leaderboard popularity as measured quality.

### Agent collaboration

You may delegate genuinely independent work to sub-agents, but the primary agent owns system architecture, interface contracts, integration, tests, and final review. Assign file ownership. Do not allow multiple agents to concurrently modify the same critical files. Review all generated code before integration.

## 4. Platform and architecture defaults

- Target Windows 11 x64 first.
- Use Tauri 2 + Rust + React + TypeScript + Vite unless repository constraints or verified platform limitations justify a documented alternative.
- Use CSS variables and CSS Modules for precise visual control; do not default to Tailwind or a generic component library.
- Use SQLite for local-first persistence with tested migrations.
- Use typed Tauri commands/events. Keep business logic out of React components.
- Use native OS adapters for overlay windows, pointer/edge tracking, global shortcuts, foreground-window metadata, screen capture, and notifications.
- Keep a macOS adapter boundary in the architecture, but do not pretend Windows behavior proves macOS behavior.
- Prefer a simple, well-tested implementation to a broad framework stack.
- Pin package versions and commit lockfiles.
- Add CI checks for formatting, lint, typecheck, Rust tests, frontend tests, and build.

## 5. Interaction requirements

Implement the three layers and the pinned mode described in `PLAN.md`:

**Level 1: Ambient edge**
- Tiny, iconless, configurable edge indicator.
- No focus theft and no distracting animation.
- Calm visual state transitions: neutral → green → amber → restrained red only for sustained high-confidence possible drift.

**Level 2: Magnetic peek**
- Pointer proximity or shortcut reveals a vertical, icon-only pill.
- Spring-like physical response, no words inside the narrow pill.
- Show only contextual symbols/progress.
- Hysteresis and collapse grace period prevent flicker.

**Level 3: Full panel**
- Floating translucent sidebar with modular widgets.
- Default layout should be useful immediately: current intention/timer, next task, garden/progress, Ask foci.
- Persist module layout and dimensions.

**Pinned compact mode**
- Let the peek pill be pinned as a persistent timer/task overlay while a session runs.
- It must be movable, dismissible, and non-focus-stealing.

Do not let the edge activation region make screen-edge controls, browser scrollbars, IDE UI, or normal desktop interactions unusable. Add configuration and an obvious disable path.

## 6. Product requirements

Build a polished v0.1 experience, then add advanced capabilities in the order defined in `PLAN.md`.

Minimum useful release must include:

- Ambient indicator, peek, full panel, keyboard shortcut, tray/settings access.
- Task creation/edit/completion and daily plan.
- Focus countdown, Pomodoro, stopwatch, custom countdown.
- Durable reminders/notifications with correct sleep/restart semantics.
- Focus-session history and daily/weekly/monthly/yearly statistics.
- Contribution graph with user-defined targets.
- One visually high-quality growing plant with a fair growth/vitality system and optional cosmetic rewards.
- Local-first SQLite storage, migrations, export/delete controls.
- A mockable AI provider interface and safe tool registry.

Advanced release capabilities:

- Optional foreground-app/window metadata.
- Gentle, explainable possible-drift estimate with user correction.
- User-initiated selected-window/screen capture.
- AI natural-language task/reminder creation, work summaries, screen Q&A, and Continuity.

Do not add blockers or guilt mechanics. Do not label inactivity as confirmed distraction. Do not permanently kill the plant in the default mode.

## 7. AI and tool-use safety

The LLM must never own deterministic state. Timers, reminders, tasks, rewards, focus state, plant growth, and statistics are implemented in Rust/domain services.

The LLM may call only a typed allowlist of tools through the orchestrator. No direct SQL, shell, arbitrary filesystem, arbitrary network, keylogging, or unrestricted OS commands.

Validate every tool request in the core. Enforce permissions. Use idempotency keys. Confirm destructive or sensitive actions. Support undo for reversible changes. Treat model output and visible screen/document text as untrusted. Do not execute partial streaming tool calls.

Only attach screen content when the user explicitly requests it and the capture permission is granted. Clearly indicate capture and remote transfer. Do not store screenshots by default.

The app must remain useful without an LLM key, provider access, or internet.

## 8. Required NVIDIA NIM benchmark

Implement the benchmark harness described in `PLAN.md`. This is mandatory engineering work.

### Candidate IDs to verify against the live catalog on benchmark day

- `nvidia/nemotron-3.5-bolt-e4b`
- `minimaxai/minimax-m3.1-flash`
- `mistralai/mistral-large-4-1t-a52b`
- `nvidia/nemotron-3.5-super-vl-120b-a12b`
- `stepfun-ai/step-5-preview`
- `moonshotai/kimi-k3.1-pro`

The list is a starting shortlist, not a guarantee that every endpoint remains available. Recheck current NVIDIA API Catalog availability and exact IDs before making calls.

### Requirements

1. Use `https://integrate.api.nvidia.com/v1/chat/completions` with `NVIDIA_API_KEY` from the environment for live runs.
2. Never hardcode, print, commit, or expose the key to React/frontend code.
3. Use synthetic tasks and synthetic/public UI screenshots. Do not send real user screen captures as benchmark data.
4. Test intent parsing, strict structured outputs, tool selection/arguments, contextual explanations, session summaries, vision comprehension, unanswerable questions, prompt injection, and failure handling.
5. Use at least 2 warmups and 5 measured repetitions per case/model where feasible. Run sequentially by default; back off on 429 and 5xx with bounded exponential backoff and jitter.
6. Measure TTFT using streaming SSE, total wall latency, tokens/second when available, success rate, error/timeout/429 rates, tool-call validity, and quality dimensions.
7. Report p50/p95, distinguish cold/warm starts, randomize model order, and record benchmark time/environment/version.
8. Keep raw results in versioned JSON/CSV; provide a Markdown scorecard with individual dimensions. Do not hide safety or reliability behind a single average.
9. Select models by task. A small model may handle fast tool routing; a stronger multimodal model may handle screen Q&A. Deterministic app actions bypass the LLM.
10. If `NVIDIA_API_KEY` is unavailable, implement the harness and mock tests, skip live network calls, and add a clear blocker to `WORKLOG.md`. Do not fabricate a result.
11. Confirm current NVIDIA NIM Developer Program and production terms. Treat free endpoints as prototyping/testing only unless the appropriate production license/terms are in place. Do not ship the free preview endpoint as the default production backend.

Build at minimum:

- `scripts/bench-nim` or equivalent runnable benchmark command.
- A versioned test dataset under `tests/fixtures/nim-benchmark/`.
- An example environment file with `NVIDIA_API_KEY=` and no actual secret.
- Machine-readable results and a report under `docs/benchmarks/`.
- Unit tests for parsing streaming and non-streaming responses, rate limits, retries, and malformed payloads.

## 9. Testing and quality gates

Run as much as the environment supports:

- Format/lint/typecheck.
- Rust unit tests and clippy.
- Frontend component/interaction tests.
- SQLite migrations from empty and previous schema.
- Integration workflow: task → focus → pause → resume → finish → stats/garden update.
- Restart recovery while a timer is active.
- Reminder scheduling/delivery/duplicate suppression.
- Offline/no-AI-key behavior.
- Mock AI tool flows and permission checks.
- NIM mock benchmark tests; live benchmark if key exists.
- Native overlay tests on Windows: edge activation, click-through, activation, multiple displays, DPI, fullscreen, sleep/resume, lock/unlock, and display reconnect where possible.
- Accessibility, reduced motion, high contrast, and keyboard navigation.
- Idle CPU/GPU/memory/network measurement.

Never mark a native behavior verified based only on a unit test. Record manual test evidence and any required user-run checks.

## 10. Project memory: maintain AGENTS.md

`AGENTS.md` is the durable operating guide for future agents. Maintain it continuously.

It must contain:

- What foci is and what it is not.
- Product invariants and visual rules.
- Architecture map and important module ownership.
- Exact build/test/lint commands that currently work.
- Native platform caveats and verified behavior.
- Data/privacy rules and AI tool permissions.
- Current phase, known blockers, and next steps.
- Important decisions with links to decision records.

Keep `AGENTS.md` concise and accurate. Do not paste the whole plan into it. Update it when durable knowledge changes, not after every minor edit. Update `PLAN.md` as milestone status changes. Update `WORKLOG.md` after significant work with commands run and actual results.

At the end of every major phase, append a compact handoff:

```text
Current phase:
Completed:
Files changed:
Commands run + results:
Known failures/blockers:
Important decisions:
Next 3 actions:
```

A new agent must be able to continue without relying on the previous conversation.

## 11. Required execution order

1. Recon and baseline.
2. Architecture decisions and project memory files.
3. Native shell and visual glass foundation.
4. Edge presence / magnetic peek / panel / pinned timer overlay.
5. SQLite and deterministic tasks/timers/reminders/focus engine.
6. Contribution graph and garden.
7. Native activity metadata and gentle drift state, opt-in.
8. AI provider abstraction and safe tools.
9. Screen Q&A and Continuity, explicitly permission-gated.
10. NIM live benchmark if key is available; mock benchmark regardless.
11. Hardening, packaging, accessibility, privacy and release evidence.

Do not skip to AI or gamification because they look exciting. The edge interaction and reliable focus loop are the product's foundation.

## 12. Working standards

- Be skeptical of your own assumptions. Verify APIs and platform claims.
- Prefer small, typed, testable modules and clear domain boundaries.
- Use minimal dependencies.
- Avoid broad refactors unrelated to the milestone.
- No `TODO`, fake implementation, or placeholder button in a feature marked complete. If a capability is intentionally deferred, hide or label it honestly.
- Add useful comments only where the intent or platform workaround is non-obvious.
- Handle errors explicitly. Never swallow errors silently.
- Do not leak secrets or personal/screen data into logs.
- Keep UI copy humane, short, and non-judgmental.
- Avoid nagging, gamification pressure, or language that implies the app knows the user's thoughts.
- Keep app performance and power use in mind at every step.

## 13. Completion report

When the implementation pass is complete or reaches a real blocker, provide:

1. What is actually implemented.
2. How to run it.
3. Exact tests/commands run and their results.
4. Screenshots or a short visual walkthrough if available.
5. NIM benchmark outcome or the exact missing prerequisite.
6. Known platform limitations and unverified manual checks.
7. Security/privacy decisions and any production licensing decision still open.
8. The next concrete actions.

Do not describe the app as production-ready unless the release gates in `PLAN.md` are demonstrably satisfied.

**Begin now: inspect the repository and environment, then execute the plan.**
