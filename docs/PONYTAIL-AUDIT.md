# Ponytail audit, 2026-12-13

A whole-repo audit using the published
[`ponytail-audit`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail-audit/SKILL.md)
instructions, followed by hand (the plugin was not installed). Fixes follow the
`ponytail` skill: the smallest complete change. The visual design is unchanged.

## What this repo does

foci is a Windows desktop focus companion: a Rust core and shell, a React
interface in three small windows, and a static website. Load assumed: one person
on one PC, running it all day, so idle work matters more than peak work.

## Must fix (all fixed)

1. **Dropbox is treated as X** (`crates/foci-core/src/classify.rs`)
   - **What this is:** A list of known sites decides what counts as off task.
   - **Problem:** It matched text anywhere, so `x.com` was found inside `netflix.com` and `dropbox.com`. Opening Dropbox counted as social media.
   - **Fix:** Site names match whole labels. Subdomains still match.
   - **If we skip it:** The glow turns red while you work.

2. **Ordinary words act as commands** (`crates/foci-ai/src/ask.rs`)
   - **What this is:** The Ask box understands short commands without AI.
   - **Problem:** It only checked how a line starts. "endpoint is broken" ended the session, and "notebook ideas" parked "ideas".
   - **Fix:** Commands must be whole words.
   - **If we skip it:** Sessions end by surprise.

3. **"10 marketing slides" means ten minutes** (`crates/foci-ai/src/ask.rs`)
   - **What this is:** The parser reads a length such as "25 min".
   - **Problem:** Any word starting with "m" or "h" counted as a unit.
   - **Fix:** Only real units count.
   - **If we skip it:** Sessions get the wrong length.

4. **"Delete all data" does not clear what is in memory** (`apps/desktop/src-tauri/src/runtime.rs`, `commands.rs`)
   - **What this is:** The button erases your data.
   - **Problem:** Settings, corrections, the running session and the pinned pill stayed loaded and could be saved again. Start with Windows stayed on. The settings form kept the old values.
   - **Fix:** Reset memory with the database, turn autostart off, reload the form.
   - **If we skip it:** Deleted data comes back.

5. **Number settings cannot be typed** (`ui/src/widgets/Settings.tsx`)
   - **What this is:** Daily goal, work and break lengths.
   - **Problem:** Each keystroke was forced into range. Typing "45" for the goal jumped to "15" after the first key.
   - **Fix:** Keep what is typed, apply it when valid, clamp on leaving the box.
   - **If we skip it:** Only the arrow buttons work properly.

## Should fix (all fixed)

6. **Reading the state writes to disk** (`crates/foci-store/src/lib.rs`)
   - **What this is:** Today's totals are refreshed whenever the screen asks for the state.
   - **Problem:** The row was rewritten every time, on every window change and every few seconds, all day.
   - **Fix:** Write only when a value changed.
   - **If we skip it:** Constant needless disk writes.

7. **Streak counting searches history once per day** (`runtime.rs`)
   - **What this is:** Counting consecutive good days, on every state read.
   - **Problem:** For each day it searched all the stored days again.
   - **Fix:** Collect the good days once, then look them up.
   - **If we skip it:** State reads slow down as history grows.

8. **Export misses a table** (`crates/foci-store/src/lib.rs`)
   - **What this is:** "Export JSON" promises everything.
   - **Problem:** The drift readings were left out.
   - **Fix:** Include them.
   - **If we skip it:** The privacy page says something untrue.

9. **Export assumes where Documents is** (`commands.rs`)
   - **What this is:** The export is saved to Documents.
   - **Problem:** It assumed `%USERPROFILE%\Documents`. OneDrive often moves that folder.
   - **Fix:** Ask Windows for the Documents folder. Deletes a hand-written helper.
   - **If we skip it:** Export errors, or saves where you do not look.

## Nice to have

Fixed:

10. **Two locks per mouse movement** (`shell.rs`). The edge thread now locks once.
11. **Unused function** `Store::sort_thought`. Deleted.

Not changed, because each needs your decision or a bigger change:

12. With AI on, a session's one-line summary can arrive after the ledger has loaded, so it shows only later. Needs a new event.
13. A window the AI failed to judge is not asked about again until 64 others have been. Retrying would use more API calls.
14. A session that crosses midnight is filed under its first day, which can affect that day's goal bonus.
15. "Delete all data" leaves the AI key in Windows Credential Manager.
16. `drift_trace` has no caller in the interface.
17. `spike.rs` and `spike.html` are a finished debug experiment. ADR 0002 still points to them.
18. The log is rotated only at start, so a long run can pass the stated 2 MB.
19. The website redraws every frame, even when nothing moves. It was left alone to keep its behaviour exactly.

## Results

Measured on one Windows 11 laptop, before and after.

| Check | Before | After |
| --- | --- | --- |
| Rows written by 500 state reads | 500 | 0 |
| Time per state read, 400 days of history (3 runs) | 0.70 to 0.72 ms | 0.45 to 0.55 ms |
| Rust tests | 92 passed | 97 passed |
| UI and tool unit tests | 38 passed | 38 passed |
| Browser checks, including visual baselines | 25 passed | 26 passed, baselines unchanged |
| End-to-end panel flows | 9 passed | 10 passed |
| Panel script, gzipped | 10.54 kB | 10.61 kB |

The benchmark was a temporary test (release build without LTO) and is not in the repo.

**Not checked:** use on real hardware (edge push by hand, the look of the glow), Windows 10, AI against a live provider, and idle CPU and memory with `just perf`.
