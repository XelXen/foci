# What foci sees, keeps and sends

foci has no account, no telemetry and no server. This page describes the code as
of 0.1; if they ever disagree, the code wins and this page is a bug.

## What it observes (in memory)
- The **app in front** (process name) and its **window title**, from Windows
  window events. Titles are used to recognise what you are doing and are shown
  in the panel unless Settings → Privacy → **Hide window titles** is on.
- For browsers, the **domain** of the address bar (e.g. `github.com`) via UI
  Automation. Full URLs are reduced to the domain immediately.
- **Idle time** (seconds since your last input), to pause when you are away.
- **One brightness number** for the strip behind the glow (adaptive ink): an
  8×8 in-memory downsample averaged to a single value when windows change, at
  most every 5 s. No image is kept. Turn it off in Settings → Privacy.
- The mouse pushing against the right screen edge (to reveal the pill).

foci never takes screenshots and never records keystrokes.

## What it stores (on your PC only)
`%APPDATA%\app.foci.desktop\foci-data.db`:
- Sessions: the intent you typed, start/end, focused minutes, drift average,
  and a one-line summary.
- Daily totals; a drift reading every 10 s, deleted after 14 days.
- Your corrections as rules: **app name and domain only** (e.g.
  `chrome.exe|youtube.com → not work`), never titles.
- Your tasks, inbox notes, reminders and settings, and the mood you pick after
  a session.
- The Deep: your creatures with their genes, families and names, the tank's
  chronicle and family sizes per block, pearls, decor, quests, achievements and
  streak.

Soundscapes are generated on your PC; nothing is downloaded or streamed.

Window titles and URLs are **not** stored. Logs (`logs/foci.log`, at most ~2 MB)
contain app events and errors, never API keys or full window titles.
Settings → Your data exports everything as JSON or deletes it. Deleting also
removes saved AI keys from Windows Credential Manager.

## What it sends (only if you turn AI on)
AI is **off** by default, and then foci makes no network requests of its own.
It never checks for updates: Settings → About → **Latest version** opens the
release page in your browser.
With AI on, requests go only to the endpoint you chose:
- **Judging an unknown window:** your session intent, the app name, the domain
  and the window title (first 160 characters). Only the intent and app name are
  sent (no title, no domain) when **Hide window titles** is on, or when
  **Local-only AI** is on and the endpoint is not on your machine.
- **Session recap:** your intent, focused minutes, drift average and block count.
- **Ask:** your message plus today's numbers (minutes focused, goal, session
  intent, streak, alarm count). No titles, domains or notes.

API keys are stored in Windows Credential Manager, not in the database or logs.
Requests are rate-limited, and AI stops trying for a minute after repeated
failures, falling back to built-in rules. A window the model could not answer
is asked about again after a minute.
