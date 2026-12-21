# Ponytail audit, 2026-12-13

A whole-repo audit using the published
[`ponytail-audit`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail-audit/SKILL.md)
instructions, followed by hand (the plugin was not installed). Fixes follow the
`ponytail` skill: the smallest complete change. The visual design is unchanged.

The audit began on v0.2.1. v0.3.0 landed on `main` while it ran, so the fixes
were moved onto it and the new code was audited too. The fixes shipped in v0.3.1.

## What this repo does

foci is a Windows desktop focus companion: a Rust core and shell, a React
interface in three small windows, a small collecting game (The Deep), and a static
website. Load assumed: one person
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
   - **Problem:** Settings, corrections, the running session and the pinned pill stayed loaded and could be saved again. Start with Windows stayed on. The settings form, header and task list kept the old values.
   - **Fix:** Reset memory with the database, turn autostart off, reload the panel.
   - **If we skip it:** Deleted data comes back.

5. **Number settings cannot be typed** (`ui/src/widgets/Settings.tsx`, `Onboarding.tsx`)
   - **What this is:** Daily goal, work and break lengths.
   - **Problem:** Each keystroke was forced into range. Typing "45" for the goal jumped to "15" after the first key.
   - **Fix:** Keep what is typed, apply it when valid, clamp on leaving the box. The first-run screen now uses the same field.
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

10. **The Stats tab builds the whole game view** (`commands_deep.rs`)
    - **What this is:** Stats shows your best streak.
    - **Problem:** To get that one number it built every creature, quest and award while holding the app's lock.
    - **Fix:** Read the streak directly.
    - **If we skip it:** Opening Stats stalls the rest of the app for longer as the collection grows.

11. **Old panels are still in the code** (`ui/src/widgets`, `ui/src/plant`)
    - **What this is:** The v0.2 panel parts that v0.3 replaced.
    - **Problem:** Eight files had no user left.
    - **Fix:** Deleted.
    - **If we skip it:** People fix bugs in code that never runs.

## Nice to have

Fixed:

12. **Two locks per mouse movement** (`shell.rs`). The edge thread now locks once.
13. **Unused function** `Store::sort_thought`. Deleted.
14. **Unticking an old task** lowered today's "tasks done" count, so the next one did not count.
15. **Opening the Deep wrote the streak shields** every time. Now only when they change.

Not changed, because each is a design choice or a bigger change. These are for you to decide:

16. Fixed later: taking a break now hatches an egg if the block ran long enough.
17. Fixed later: a hatch's quality now uses the drift of its own block.
18. The v0.2 tree and garden commands are still in the Rust app with no screen using them. [ADR 0008](adr/0008-v03-the-deep.md) keeps the tree's code and data on purpose, so this needs no action unless that decision changes.
19. Fixed later: "Delete all data" now removes the AI keys too.
20. Fixed later: a session that crosses midnight is filed in one part per day, so each day counts only its own minutes.

Six smaller ones are left out of the list: a late AI summary in the ledger, no
retry for a window the AI failed to judge, the unused `drift_trace` command, the
finished `spike.rs` experiment, log rotation only at start, and the website
redrawing every frame. Fixed later: a window the AI could not answer is asked
again after a minute, the log also rotates while foci runs, and the website
writes styles only when a value changes.

## Results

Measured on one Windows 11 laptop.

The speed of reading the app's state, on v0.2.1 before and after the fix:

| Check | Before | After |
| --- | --- | --- |
| Rows written by 500 state reads | 500 | 0 |
| Time per state read, 400 days of history (3 runs) | 0.70 to 0.72 ms | 0.45 to 0.55 ms |

The benchmark was a temporary test (release build without LTO) and is not in the repo.

Tests on v0.3.0 with the fixes:

| Check | Result | Added by this audit |
| --- | --- | --- |
| Rust tests | 114 passed | 7 |
| UI and tool unit tests | 38 passed | 0 |
| Browser checks, including visual baselines | 27 passed, baselines unchanged | 2 |

**Not checked:** use on real hardware (edge push by hand, the look of the glow and
the tank), Windows 10, AI against a live provider, and idle CPU and memory with
`just perf`. The new drawing code (`ui/src/deep`) was read only in part.
