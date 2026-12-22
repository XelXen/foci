# What foci sees, keeps and sends

[Docs home](README.md) · [User guide](USER-GUIDE.md) · [Troubleshooting](TROUBLESHOOTING.md)

foci has no account, no telemetry and no server. This page describes the code in this repository. If the two ever disagree, that is a bug.

## What it looks at

Only while it runs, and only in memory:

- **The window in front:** the app's name and the window's title. That is how foci tells whether you are on your goal.
- **In a browser, the site** in the address bar, such as `github.com`. The rest of the address is dropped at once.
- **Whether a browser window is private** (incognito). See below.
- **Whether the program in front is a game,** as a yes or no. Windows keeps a list of games for its Game Bar, and Steam, Epic and other shops install games in folders of their own; foci compares the program with both. It does not keep where your programs are installed.
- **How long ago you last touched the mouse or keyboard,** never what you typed. After 4 minutes the session's clock stops.
- **What could explain that you touch nothing,** as yes-or-no questions to Windows: does an app keep the screen on, can something be heard, and which app is using the microphone? So a lecture or a call is not taken for absence. foci listens to nothing and records nothing.
- **One brightness number** for the strip of screen behind the glow, at most every 5 seconds, so that the glow stays readable over light windows. No picture is kept. You can turn it off in Settings → Privacy.
- **The mouse pushing against the right edge,** to bring out the pill.

foci never takes screenshots and never records keystrokes.

### Private windows stay private

In a private (incognito) browser window foci still notices when you drift, but it keeps no name, shows none and never asks the AI about it. That time is filed as "Something else". So is time on dating, adult and gambling sites in any window.

foci recognises private windows of Chrome, Edge and Firefox, and of other browsers that mark them the same way. A browser that does not mark them looks like any other window.

## What it keeps

Everything is on your PC, in `%APPDATA%\app.foci.desktop\foci-data.db`, until you delete it:

- **Sessions:** the goal you typed, start and end, minutes focused, drifted and away, how the session went (one letter per half minute), and how you said it felt. With AI on, a one-line summary too.
- **The session that is running,** saved every 15 seconds so that a crash loses nothing.
- **Minutes per app and site, per day,** for "Where the time went".
- **What you told foci:** the app or site, work or not work, and the goal you said it for. Settings lists them, and you can take each one back.
- **Your tasks, parked thoughts, reminders and settings.**
- **The Deep:** your creatures, their families, the chronicle, pearls, quests and streak.
- **After an update that changes the format of this file:** the old one too, as `foci-data.v5.db` beside it, so that you can [go back](TROUBLESHOOTING.md#i-want-to-go-back-to-040). foci removes it at its first start after 30 days.

**Window titles and web addresses are never stored.** The log (`logs\foci.log`, about 2 MB at most) holds app events and errors, never API keys or full window titles.

Settings → Your data exports everything as JSON, or deletes everything, including that old file and saved AI keys in Windows Credential Manager.

## What it sends

**Nothing, unless you turn AI on.** AI is off by default, and then foci makes no network requests of its own. Its sounds are part of the app. It does not check for updates either: Settings → About → **Latest version** opens the download page in your browser.

With AI on, foci talks only to the endpoint you chose:

| When | What is sent |
| --- | --- |
| foci cannot tell whether a window fits your goal | Your goal, the app, the site and the first 160 characters of the title |
| A session ends | Its goal, minutes, average drift and number of blocks, for the summary |
| You ask something in Plan | Your message, and today's numbers: minutes, daily goal, streak, number of reminders, and the running session's goal and minutes |

- **Hide window titles** (Settings → Privacy) keeps titles and sites out of all of it. So does **Keep it on this PC**, unless the endpoint is on your PC anyway. Then only the goal and the app's name are sent.
- Private windows are never sent, whatever the settings.
- Your API key is kept in Windows Credential Manager, not in foci's database or log.
- foci limits how often it asks, and pauses for a minute after repeated failures. Without an answer it decides by its own rules.
