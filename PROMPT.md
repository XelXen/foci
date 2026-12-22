# The brief

foci is a Windows focus companion that you feel more than you look at. A glow at the right edge of the screen warms while you drift and cools when you come back. Push the mouse against that edge and a glass pill pours out; click it and a panel opens. Every block of focus you finish hatches a creature in the Deep.

It should feel like a piece of art that happens to be useful: calm, quick, private, finished to the last pixel.

[AGENTS.md](AGENTS.md) says how to work here, [docs/DECISIONS.md](docs/DECISIONS.md) why things are the way they are, [PROGRESS.md](PROGRESS.md) where they stand.

## What makes it foci

1. **At the edge of your eye.** The glow says it before any word does. Nothing asks to be looked at.
2. **It never blocks and never nags.** You decide what to do about a red glow, including nothing.
3. **It forgives.** Drift builds slowly and fades fast. A glance is free, and doubt counts as work.
4. **It listens to your goal.** The goal you type decides what counts as work, foci says how it read it, and one tap corrects it.
5. **Its numbers are honest.** Only time you were there counts, and none of it gets lost.
6. **A few things, done perfectly.** Removing something is progress.
7. **Glass, light and quiet type.** On the glow and the pill, colour means your state and nothing else.
8. **Private by default, light on the machine.** Everything works offline and with AI off, within 180 MB and 2% of one core.

If a feature works against one of these, the feature loses.

## Never

- Block, close, hide or minimise somebody's apps or websites, open a dialog during focus, or play a sound nobody turned on.
- Take a screenshot nobody asked for, or keep one nobody saved.
- Send window titles, sites or pictures to a model elsewhere while "Keep it on this PC" is on, or anything about a private window ever.
- Move or resize a native window to animate it, or rearrange the panel while someone looks at it.
- Commit a secret or log one, or log a window title in full. Keys live in `.env` (ignored by git) and in Windows Credential Manager.
- Switch off a test to get to green, or call something checked that was not.

## How good is good

- **Look at it.** Every screen you touch gets opened at real size, over light, dark and busy backgrounds, and criticised before anyone else sees it.
- **Try to break it:** a crash in the middle of a session, a PC that sleeps, midnight, a second monitor, an empty goal, a name with 60 letters.
- **Write down what was measured and what was not tried,** in those words.

## Working alone

Change, add or remove anything that serves this page. No plan, phase or earlier decision outranks a better idea; when you change a decision, rewrite its entry. Ask the owner before anything leaves this PC: a push, a tag, a release, an upload. What only the owner can do goes under "Needs the owner" in PROGRESS.md, and the work goes on around it.

## Not built yet

- macOS. The core, the interface and the AI crate are portable; sensing and the shell are not written.
- Signed installers and an updater (needs a certificate and keys).
- "Look at my screen" for Ask: only on request, with a sign that it is happening, and nothing kept.
- Goals in languages other than English.
