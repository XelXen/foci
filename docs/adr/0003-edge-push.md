# 0003 Edge push: Raw Input deltas + pure detector, dwell on open edges

- Status: accepted; touchpad validation pending (2026-12-10)

## Context
The pill reveals when the cursor is pinned at the right edge and the mouse keeps moving right (PLAN.md §1.6). The cursor can't move past the edge, so cursor position alone can't see the push.

## Decision
- `foci_shell::win_input::listen()`: a message-only window registers Raw Input for mice with `RIDEV_INPUTSINK`. Each `WM_INPUT` yields `Cursor{x,y}` (`GetCursorPos`) plus `Raw{dx}`. Absolute devices (tablets, RDP) are skipped.
- `foci_shell::edge_push::EdgePush` (pure, 7 unit tests): at the edge (≤ 2 px) and inside the band (±220 px of the glow centre), sum rightward deltas over 350 ms, and reveal at ≥ 90 counts (config). It fires once per edge visit and re-arms after leaving. If another monitor continues past the edge, it uses **dwell** instead (450 ms at < 0.15 px/ms).
- The hotkey is always available as a fallback; any listener failure logs once at `info`.

## Evidence (`cargo run -p foci-shell --release --example edge_probe -- synth`, 2026-12-10)
Synthetic push via `SendInput` (6 counts every 10 ms) with the cursor at x = 2559 on a 2560 px screen: `raw_events=30 sum_dx=180 max_cursor_x=2559 revealed=Some((148 ms, Push))`. Deltas keep arriving while the cursor is clamped. The detector costs < 1 µs per event.

## Open
- Precision touchpad (Raw Input delivers deltas; feel and threshold not tuned) and two-finger edge swipes: needs a human with a laptop (`edge_probe 20` listens without moving the cursor).
- Threshold scaling by pointer speed/DPI is applied by the caller; tune once on real hardware.
