<p align="center"><img src="assets/brand/icon.png" width="120" alt="foci logo" /></p>

# foci

[![ci](https://github.com/XelXen/foci/actions/workflows/ci.yml/badge.svg)](https://github.com/XelXen/foci/actions/workflows/ci.yml) [![release](https://img.shields.io/github/v/release/XelXen/foci)](https://github.com/XelXen/foci/releases/latest)

**Download:** the Windows installer from [the latest release](https://github.com/XelXen/foci/releases/latest) (unsigned for now: SmartScreen → *More info* → *Run anyway*).

A calm focus companion for Windows. A soft glow on the right edge of your screen
shows, at a glance, whether you are drifting from what you meant to do: green
when you are on it, warming to amber and red as you wander. It never blocks
anything. Coming back is rewarded, and a tree grows from your real focused time.

## Using it
- **Glow.** Always at the right edge, quiet unless you drift. It hides itself in
  presentations and fullscreen apps.
- **Pill.** Push the mouse against the right edge, next to the glow, to reveal a small
  glass pill (timer, goal or next alarm). Click it to open the panel.
  Ctrl+Alt+F toggles the panel from anywhere. The tray icon works too.
- **Panel.** Start a session with an intent ("Fix the login bug", 25/50/90 min),
  take breaks, and correct foci in one tap when it misjudges a window
  ("It's work" / "Not work"). It also has today's progress and a 20-week grid,
  your tree, a ledger of sessions, alarms and a parking lot for stray thoughts.
- **Ask.** Type to foci: "start 25 min on the report", "break 10 min",
  "remind me in 15 min to stretch", "park: email Sam", "goal 3 hours", "done".
  These work offline; with AI turned on you can also ask questions.
- **Tree.** Grows only from focused time, wilts when you fall well short of your
  daily goal, and dies after a week of very low days (new trees get two weeks of
  grace). Dead trees rest in your Forest. Dew and Rain from steady work buy
  cosmetics in the garden, which is open outside focus time. Nothing you buy
  makes a tree grow.

## AI (optional, off by default)
foci works fully without AI: built-in rules and your corrections decide what is
work. Turning AI on lets a model judge windows foci does not know, write a
one-line session recap and answer Ask questions. Choose in Settings → AI:
- **Ollama / LM Studio:** a model on your own machine.
- **NVIDIA NIM** or **Custom:** any OpenAI-compatible endpoint, with your own key.
  The key is kept in Windows Credential Manager.

See [docs/PRIVACY.md](docs/PRIVACY.md) for exactly what is sent.

## Install
Run `foci_<version>_x64-setup.exe`, a per-user install with no admin prompt. The
builds are not code-signed yet, so Windows SmartScreen may warn on first run
(More info → Run anyway). WebView2 is installed automatically if missing.
foci can start with Windows (Settings → Start with Windows).

## Your data
Everything stays on your PC in `%APPDATA%\app.foci.desktop\foci-data.db`.
Settings → Your data exports it all as JSON or deletes it. Logs for bug reports
are in the `logs` folder next to it (Settings → About → Open logs folder).

## Building from source
Windows 10/11, Rust (pinned in `rust-toolchain.toml`), Node ≥ 22, pnpm, `just`.
```powershell
just setup
just verify          # format, lint, types, all tests, visual baselines
pnpm tauri build     # NSIS + MSI in target/release/bundle
```
Contributor and agent notes: [AGENTS.md](AGENTS.md). Release steps:
[docs/RELEASE.md](docs/RELEASE.md). Design decisions: [docs/adr](docs/adr).

## License
MIT or Apache-2.0, at your option ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)).
