# 0004 Sensing on Windows: WinEvent hooks + UI Automation

- Status: accepted (2026-12-10); follow-up done the same day

## Context
foci must know the foreground app, title and (for browsers) domain with low latency and near-zero idle cost (PLAN.md §1.5).

## Options
1. Poll `GetForegroundWindow` on a timer.
2. **Event-driven** `SetWinEventHook(EVENT_SYSTEM_FOREGROUND | EVENT_OBJECT_NAMECHANGE)`, out of context, on a dedicated STA thread with its own message loop; process names via `QueryFullProcessImageNameW`; browser URLs via UI Automation (first `Edit` descendant, `ValuePattern`), cached per window; idle via `GetLastInputInfo` on a 5 s `SetTimer`.

## Decision
Option 2 (`crates/foci-sense/src/windows.rs`). Only the domain is kept from a URL (`foci_core::activity::domain_of`).

## Evidence (`just sense-probe 45`, release, Win11, 2026-12-10)
Switching between Notepad, Edge and Chrome (isolated throwaway profiles), 27 events:

| Metric | p50 | p95 | max |
|---|---|---|---|
| OS event → callback (ms) | 0 | 0 | 15 |
| Process + title resolve (ms) | 0.10 | 0.16 | 0.27 |
| URL read via UIA (ms, n=13) | 32 | 199 | 296 |

- Probe CPU: 141 ms over 45 s of constant switching (≈0.3% of one core); idle cost is one timer tick every 5 s.
- Domains read correctly for Edge (github.com, en.wikipedia.org) and Chrome (youtube.com, docs.rs).
- IdleStart fired correctly when the machine had been idle > 120 s.

## Consequences / follow-ups
- **Follow-up:** the first UIA address-bar lookup per window takes 130–300 ms and currently runs inside the hook callback, delaying the event. Emit the event immediately with `domain: None`, then resolve the URL on a worker and send a `TitleChanged` with the domain.
  - **Done (2026-12-10):** URL reads run on a `foci-url` STA thread with its own UIA instance and element cache. The hook waits at most `url_wait_ms` (40 ms, enough for a cached 1–30 ms read); a slower first lookup emits without a domain and the worker follows up with a `TitleChanged`, unless a newer event or another window has taken over. Stale requests are coalesced. Probe re-run confirms non-browser events are unaffected; a live browser re-measure is still owed (needs someone at the keyboard switching tabs).
- Firefox, Brave, Arc and Opera are untested (not installed here). Firefox's URL bar is an `Edit` with automation id `urlbar-input`; verify it on CI or human hardware.
- Transient empty-title browser windows appear during startup; the engine should debounce them.
