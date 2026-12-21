<h1 align="center">
  <a href="https://xelxen.github.io/foci/"><img src="assets/brand/social-preview.png" alt="foci: one thin line of light" width="860"></a>
</h1>

<p align="center">
  <b>A calm focus companion for Windows.</b><br>
  A soft glow on the edge of your screen shows when you drift. It never blocks anything.<br>
  Every block you finish hatches a creature into a living ocean.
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
  <a href="https://www.youtube.com/watch?v=CNK-fPFpqjQ">Film</a> &middot;
  <a href="docs/USER-GUIDE.md">User guide</a> &middot;
  <a href="docs/TROUBLESHOOTING.md">Troubleshooting</a> &middot;
  <a href="docs/PRIVACY.md">Privacy</a> &middot;
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

## Watch the film

<p align="center">
  <a href="https://www.youtube.com/watch?v=CNK-fPFpqjQ"><img src="docs/images/film.jpg" alt="Your Brain on Focus: the foci launch film, on YouTube" width="720"></a><br>
  <a href="https://www.youtube.com/watch?v=CNK-fPFpqjQ"><b>Your Brain on Focus</b></a>, three minutes on YouTube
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

The light is drawn as a few neighbouring shades that flow slowly along the edge, so a green glow can look teal at one end. Only the overall colour means something, and soft blue means a break.

<p align="center"><img src="docs/images/glow-key.png" alt="How to read the glow: green is focused, amber is drifting, red is drifted, soft blue is a break" width="640"></p>

## What you get

<table>
<tr>
<td width="50%" valign="top">
<h3>Sessions</h3>
Say what you are doing and pick 25, 50 or 90 minutes. Correct foci in one tap when it misjudges a window.
<br><br>
<img src="docs/images/home-focus.png" alt="A running session: the focus ring with an egg inside" width="300">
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
<h3>The Deep</h3>
Every block you finish hatches a creature into your own ocean. Your focus hours take you deeper, through seven zones from the Sunlit Shallows to the Trench.
<br><br>
<img src="docs/images/deep.png" alt="The Deep tab: a tank of creatures in the Abyss" width="300">
</td>
<td valign="top">
<h3>A living tank</h3>
Each creature you hatch founds a family. When a block ends, the tank lives out your focus: food comes with focus, families breed and compete, and a mutation can grow teeth and turn a line of reef fish into hunters. Nothing changes between blocks, so there is nothing to miss.
<br><br>
<img src="docs/images/life.png" alt="The tide of families over the last blocks, and a card per leading family" width="300">
</td>
</tr>
<tr>
<td valign="top">
<h3>Hatching</h3>
Longer blocks with less drift hatch rarer creatures, with a rare guaranteed within ten. The hatch tells you what happened while you focused. Pearls buy decor only, never a hatch.
<br><br>
<p align="center"><img src="docs/images/hatch.png" alt="A rare creature hatching, with what happened in the tank while you focused" width="300"></p>
</td>
<td valign="top">
<h3>The chronicle</h3>
Everything that happened in the tank, block by block: who hatched, who was born, the first hunter, the records.
<br><br>
<img src="docs/images/chronicle.png" alt="The chronicle: what happened in the tank, block by block" width="300">
</td>
</tr>
<tr>
<td valign="top">
<h3>Plan</h3>
Tasks with block estimates, an inbox for stray thoughts, and reminders.
<br><br>
<img src="docs/images/plan.png" alt="The Plan tab: tasks, inbox and reminders" width="300">
</td>
<td valign="top">
<h3>Stats</h3>
This week against last, the hours you focus best, and your records.
<br><br>
<img src="docs/images/stats.png" alt="The Stats tab: this week against last and the hours you focus best" width="300">
</td>
</tr>
<tr>
<td valign="top">
<h3>A hands-on first run</h3>
The first time you open foci, a dive of six steps shows how it works: drag the glow through its colours, push the edge to bring out the pill, correct a wrong guess and hatch an egg. Already know it? One quick setup screen instead.
</td>
<td valign="top">
<p align="center"><img src="docs/images/onboarding.png" alt="The first-run welcome: have you used foci before?" width="300"></p>
</td>
</tr>
</table>

Screenshots are rendered from the app's own interface with sample data, not captured from a desktop.

## Install

1. Download `foci_<version>_x64-setup.exe` from the [latest release](https://github.com/XelXen/foci/releases/latest).
2. Run it. It installs for your user only, with no admin prompt. WebView2 is added if it is missing.
3. The builds are not code-signed yet. If SmartScreen warns, choose **More info**, then **Run anyway**.

Each release includes `SHA256SUMS.txt`. Tested on Windows 11 only. There is no macOS build yet. foci does not update itself: **Settings → About → Latest version** opens the download page.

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

The [user guide](docs/USER-GUIDE.md) covers every part, including settings.

## Your data stays yours

* Everything is kept on your PC in `%APPDATA%\app.foci.desktop\foci-data.db`.
* No account, no telemetry, no server.
* No screenshots and no keystroke recording.
* AI is **off** by default. You can point it at a model on your own machine (Ollama or LM Studio) or any OpenAI-compatible endpoint with your own key, kept in Windows Credential Manager.
* Export everything as JSON, or delete it all, AI keys included, from Settings.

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
