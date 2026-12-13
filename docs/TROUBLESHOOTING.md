# Troubleshooting

[Docs home](README.md) · [User guide](USER-GUIDE.md) · [Privacy](PRIVACY.md)

## Windows warns when I run the installer

The builds are not code-signed yet. Choose **More info**, then **Run anyway**. To check the file, compare it with `SHA256SUMS.txt` on the release page:

```powershell
Get-FileHash .\foci_<version>_x64-setup.exe -Algorithm SHA256
```

## I cannot see the glow

It hides during fullscreen apps and presentations. Otherwise look at the right edge of your screen, and check that foci is in the tray. Over a light background, keep the darker glow setting on.

## The pill does not appear when I push the edge

Push next to the glow, or turn on the setting that lets the pill appear anywhere along the edge. `Ctrl+Alt+Space` shows the pill and `Ctrl+Alt+F` opens the panel. The edge push has not been checked on precision touchpads.

## A shortcut does nothing

Another app may already use it. Use the tray icon.

## foci thinks my work is a distraction

Press **It's work**. The correction is remembered. Telling foci what you are working on also helps it judge.

## The assistant says it can only run quick commands

AI is off by default. Turn it on in Settings → AI and choose a provider. For Ollama or LM Studio, start it first.

## Reporting a bug

Open Settings → About → **Open logs folder** and attach `foci.log` to an [issue](https://github.com/XelXen/foci/issues). Logs do not contain API keys or full window titles. Read it before you share it.
