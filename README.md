<h1 align="center">
  <a href="https://xelxen.github.io/foci/"><img src="assets/brand/social-preview.png" alt="foci: one thin line of light" width="860"></a>
</h1>

<p align="center">
  <b>A calm focus companion for Windows.</b><br>
  A soft glow on the edge of your screen shows when you drift. It never blocks anything.
</p>

<p align="center">
  <a href="https://github.com/XelXen/foci/actions/workflows/ci.yml"><img src="https://github.com/XelXen/foci/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/XelXen/foci/releases/latest"><img src="https://img.shields.io/github/v/release/XelXen/foci" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2011-1ED47A" alt="Windows 11">
  <img src="https://img.shields.io/badge/license-MIT%20or%20Apache--2.0-1ED47A" alt="MIT or Apache 2.0">
</p>

<p align="center">
  <a href="https://github.com/XelXen/foci/releases/latest"><b>Download</b></a> &middot;
  <a href="https://xelxen.github.io/foci/">Website</a> &middot;
  <a href="docs/USER-GUIDE.md">User guide</a> &middot;
  <a href="docs/TROUBLESHOOTING.md">Troubleshooting</a> &middot;
  <a href="docs/PRIVACY.md">Privacy</a> &middot;
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

## The glow

![The edge glow in six steps, from green through amber to red](docs/images/glow.png)

Green while you are on task. It warms to amber and then red as you wander, and cools quickly when you come back.

| Time off task | What you see |
| --- | --- |
| First 15 seconds | Nothing changes. A glance is free |
| About 1 minute | Amber |
| About 2½ minutes | Red |
| Back on task | Fades toward green, half of it every 6 seconds |

## What you get

<table>
<tr>
<td width="50%" valign="top">
<h3>Sessions</h3>
Say what you are doing and pick 25, 50 or 90 minutes. Correct foci in one tap when it misjudges a window.
<br><br>
<img src="docs/images/now-focus.png" alt="A running session with 18 minutes left and correction buttons" width="400">
</td>
<td width="50%" valign="top">
<h3>The pill</h3>
Push your mouse into the right edge and a small glass pill appears with your timer, goal or next alarm.
<br><br>
<p align="center"><img src="docs/images/pill.png" alt="The pill showing the daily goal" width="140"></p>
</td>
</tr>
<tr>
<td valign="top">
<h3>Today</h3>
Progress toward your daily goal, and a grid of recent days.
<br><br>
<img src="docs/images/today.png" alt="Today's focused time and the day grid" width="400">
</td>
<td valign="top">
<h3>The Deep</h3>
Every block you finish hatches a creature into your own living ocean. Focus hours take you deeper, through seven zones, and your creatures breed and evolve.
<br><br>
<img src="docs/images/deep.png" alt="The Deep tab: a tank of creatures with depth and zone" width="400">
</td>
</tr>
<tr>
<td valign="top">
<h3>Parking lot and alarms</h3>
Put a stray thought aside instead of opening a new tab. Set a reminder in a few words.
<br><br>
<img src="docs/images/parking-items.png" alt="Two parked thoughts" width="400"><br>
<img src="docs/images/alarms-one.png" alt="One alarm set" width="400">
</td>
<td valign="top">
<h3>Hatching</h3>
Longer blocks with less drift hatch rarer creatures, with a rare guaranteed within ten. Pearls buy decor only, never a hatch.
<br><br>
<p align="center"><img src="docs/images/hatch.png" alt="A creature hatching from an egg" width="300"></p>
</td>
</tr>
</table>

Screenshots are rendered from the app's own interface with sample data, not captured from a desktop.

## Install

1. Download `foci_<version>_x64-setup.exe` from the [latest release](https://github.com/XelXen/foci/releases/latest).
2. Run it. It installs for your user only, with no admin prompt. WebView2 is added if it is missing.
3. The builds are not code-signed yet. If SmartScreen warns, choose **More info**, then **Run anyway**.

Each release includes `SHA256SUMS.txt`. Tested on Windows 11 only. There is no macOS build yet.

## Using it

| You want to | Do this |
| --- | --- |
| See how you are doing | Look at the right edge |
| Peek at the timer | Push the mouse against the right edge, or `Ctrl+Alt+Space` |
| Open the panel | Click the pill, press `Ctrl+Alt+F`, or use the tray icon |
| Start by typing | `start 25 min on the report` |
| Take a break | `break 10 min` |
| Set a reminder | `remind me in 15 min to stretch` |
| Park a thought | `park: email Sam` |

The [user guide](docs/USER-GUIDE.md) covers every part, including settings. Parts of it still describe the v0.2 tree, which v0.3 replaced with The Deep.

## Your data stays yours

* Everything is kept on your PC in `%APPDATA%\app.foci.desktop\foci-data.db`.
* No account, no telemetry, no server.
* No screenshots and no keystroke recording.
* AI is **off** by default. You can point it at a model on your own machine (Ollama or LM Studio) or any OpenAI-compatible endpoint with your own key, kept in Windows Credential Manager.
* Export everything as JSON, or delete it, from Settings.

[PRIVACY.md](docs/PRIVACY.md) lists exactly what is seen, stored and sent.

## Build from source

Windows 10 or 11, Rust (pinned in `rust-toolchain.toml`), Node 22 or newer, pnpm and `just`.

```powershell
just setup
just verify
pnpm tauri build
```

See [DEVELOPMENT.md](docs/DEVELOPMENT.md) for the code map and daily commands.

## License

MIT or Apache-2.0, at your option ([LICENSE-MIT](LICENSE-MIT), [LICENSE-APACHE](LICENSE-APACHE)).
