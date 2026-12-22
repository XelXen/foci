# Troubleshooting

[Docs home](README.md) · [User guide](USER-GUIDE.md) · [Privacy](PRIVACY.md)

## Windows warns when I run the installer

The builds are not code-signed yet. Choose **More info**, then **Run anyway**. To check the file, compare it with `SHA256SUMS.txt` on the release page:

```powershell
Get-FileHash .\foci_<version>_x64-setup.exe -Algorithm SHA256
```

## I cannot see the glow

It hides in fullscreen apps and presentations. Otherwise look at the right edge of your screen, and check that foci is in the tray. Over a light background, keep **Adapt the glow to light backgrounds** on (Settings → Privacy).

## The pill does not appear when I push the edge

Push next to the glow, or turn on **Reveal anywhere on the edge** in Settings. With another monitor or the taskbar behind that edge there is nothing to push against: rest the mouse there for half a second instead. `Ctrl+Alt+Space` always shows the pill and `Ctrl+Alt+F` opens the panel. The edge push has not been tried on precision touchpads.

## A shortcut does nothing

Another app may already use it. Use the tray icon.

## foci takes my work for a distraction

Press **It's work** during the session. It holds for this goal and goals like it; **Always** makes it hold for every goal. A goal that says what it is about ("Write the biology essay" rather than "Work") helps foci judge.

## foci takes a distraction for work

Press **Not work**. Settings → **What you told foci** lists what you said and takes it back.

## The clock stopped although I was working

After 4 minutes without the mouse or keyboard foci takes you for away, unless a video is playing or you are on a call. When you are back it asks whether that time was work: press **It was**.

## My session ended by itself

You were away for an hour. It is filed as ended when you left.

## Stats show "Something else"

That is time foci keeps no name for: private (incognito) windows, a few private kinds of sites, and browser pages it could not read.

## The assistant says it can only run quick commands

AI is off by default. Turn it on in Settings → **AI, if you want it** and choose a provider. For Ollama or LM Studio, start it first.

## Reporting a bug

Open Settings → About → **Open logs folder** and attach `foci.log` to an [issue](https://github.com/XelXen/foci/issues). Logs do not contain API keys or full window titles. Read it before you share it.
