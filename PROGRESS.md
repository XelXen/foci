# PROGRESS

Where foci stands, newest first. What each release changed is in [docs/release-notes](docs/release-notes), older handoffs are in this file's history.

## 0.5.1: games and PDFs (2026-12-23)

- **foci recognises games it has never heard of.** They used to count as work after 20 seconds. Now it asks Windows, which keeps a list of games, and looks whether a shop installed the program (ADR 0010, with what was tried before).
- **A PDF or another file opened in the browser counts as reading.** Chromium shows its address as `C:/…`, and foci only understood `file://`, so it took such a page for an unknown one.
- **What shops sell besides games stays what it is.** RPG Maker, 3DCoat or VTube Studio from Steam are tools, and beside a study room like Spirit City the glow waits. The new rule alone would have called them games, so `config/places.toml` knows them by name now.
- **425 more programs known by name** in all, from slicers and emulators to VPN clients. Of 554 common Windows programs written down from memory, foci knew 350 and now knows 479; nearly half of the rest are games, which it now recognises anyway.

**Checked:** 219 Rust tests, 65 unit tests in TypeScript and JavaScript, 48 pictures and flows in a browser. With real windows: a program in a `steamapps` folder is a game, the same program in another folder is not.

**Not checked:** a game started for the first time. foci asks each time a program comes to the front, and then every 5 seconds for a minute in case Windows lists it late, but how late that is has not been measured.

## A new website (2026-12-23)

The page is one dive in the sea of the launch film, drawn live in the browser (WebGL2, no libraries): the submarine goes from the surface to the trench, lit by the page's own light on the right edge. Leave the tab, and that light and the tab's icon warm. The goal demo runs the app's rules on any goal somebody types, the panel on the page is the app's own with sample data, and at the end something hatches.

- **The same dive at any scroll speed.** Scrolling says where to, and the page plays there at its own pace: a push goes on to the next words, and all of it takes about 50 seconds, whether with a fast wheel, a slow one, a trackpad, the keyboard or a finger.
- **Sharp.** The sea has every pixel of the screen. While it moves, a slow or busy graphics chip first gets fewer pictures a second and then slightly fewer pixels; where somebody stops to read, all of them are back. A computer that can't draw it gets finished pictures.

**Checked:** twelve screen sizes from a 320-pixel phone to 2560 by 1080; by script, whole visits with five kinds of scrolling, leaving and coming back, the pill, the panel, typed goals, the film, the keyboard, reloads and resizing (`ui/tests/site.spec.ts` keeps the main ones). On integrated Intel graphics at 2560 by 1600: 57 to 60 pictures a second with every pixel; with another program using nearly all of the chip, 43 to 60 on the way at 72 to 85 % of the pixels across. Also with a processor slowed down six times, without the chip's timers, and without a graphics chip.

**Not checked:** Safari, Firefox, a phone in the hand (only its screen sizes, in Chromium), and a really old computer (only slowed-down and made-up ones).

## 0.5.0: the goal decides (2026-12-22)

**What changed**

- **Your goal decides what counts as work.** Fixed lists of work sites and time wasters are gone: a window is held against the goal you typed, foci says how it read the goal and why a window counts, and one tap corrects it for goals like that one (ADR 0010). What is open matters too, not only the app: a biology essay in Word is not "fix the login bug".
- **Only time you were there counts.** The clock stops when you walk away, unless a video or a call explains the silence. A session survives a crash, a restart and sleep (ADR 0011).
- **foci says things beside the pill** when a block, a break or an absence ends or a reminder is due, with the answers on the card. It takes no focus and goes by itself (ADR 0012).
- **A session is a dive.** The recap and Stats draw how deep you got and what pulled you out. Stats also shows where the time went and the hours you focus best.
- **New interface** for Home, Plan, Stats, Settings and the first run, a real recording of rain, and private windows that stay private everywhere.
- **Without a session nothing drifts.** A feed used to redden the edge with no goal set, and the next session began with that red. Now the light rests in soft blue until you start, and every session starts clean.
- **Typed commands are read whole.** "Finish the report" used to end the session, and so did "end the break". The box in Plan also learned "remind me at 5 pm", "back to work" and "10 more min", all without AI.
- **Pinning the pill** is a yes or no. It used to remember one face, and showed the goal all through a session if it was pinned before.
- **Gone:** the old tree game and its economy, the day parts, the spike code, the plan and the separate ADR files. [docs/DECISIONS.md](docs/DECISIONS.md) holds what is still true.
- **An update has a way back.** 0.4.0 crashes on the new database format, so the old file stays beside the new one for 30 days ([how to go back](docs/TROUBLESHOOTING.md#i-want-to-go-back-to-040)).
- **`just perf` and `just dev` run on data of their own.** They used to open the history of whoever ran them, and a new build converts it.
- **The website** shows the app's own answers for the same windows under different goals.

**How often the words alone are right** (no AI; `cargo test -p foci-core --test goals`)

| Set | Cases | Written before the rules, first try | Now | 0.4.0 |
|---|---|---|---|---|
| Everyday goals | 143 | 138 | 143 | 116 |
| Varied goals | 128 | 122 | 126 | 98 |
| The judge benchmark | 30 | 28 | 30 | 28 |
| Something else open in the right app | 181 | see below | 179 | not measured |

The last set came in three parts. The first 83 scored 62 before there was a rule, 83 with it. The next 50 were written after the rule and scored 47. The last 48 scored 32 before the rule learned about goals with a subject, 46 with that, and 48 since study sites count as schoolwork.

**Checked**

- Everything in `just verify`: 211 Rust tests, 46 unit tests in TypeScript, 40 pictures and flows in a browser.
- The release build itself, 10 tests through its own windows: first run, a session from start to end, one that outlives a crash, typed commands, the click on the pill.
- Idle for 60 s with nobody at the PC, three runs: 132 to 134 MB of private memory (budget 180 MB) and 0.9 to 1.2 % of one core (budget 2 %). While somebody works on it, 1 to 1.9 %. Two such runs came to 3.4 and 3.8 %, probably with the pill or panel open; that did not happen again. The installer is 3.6 MB.
- The upgrade of a copy of a real 0.4.0 database, and the way back: the published 0.4.0 crashes on the new file and runs on the copy that was kept.

**Not checked:** a push of a real mouse against the edge, a real call, the chime and the tray tooltip by ear and eye, a laptop with a touchpad, Windows 10, private windows in Firefox, and AI against a live model (its prompts and client are the ones 0.4.0 shipped).

**Known limits:** goals are read in English. If another program keeps the screen on, foci's own rain can pass for a video while you are away.

## Next

- Everything under "Not built yet" in [PROMPT.md](PROMPT.md).

## Needs the owner

- [ ] Rotate the NVIDIA key that was pasted in a chat (build.nvidia.com), and read NVIDIA's terms before NIM becomes a suggested endpoint.
- [ ] A code-signing certificate and updater keys (ADR 0007).
- [ ] The checks above that need hands: a touchpad, a Windows 10 22H2 machine, a call, Firefox.
- [ ] Your taste on real hardware: the glow, the pill pouring out, the cards beside it.
- [ ] GPG at the keyboard. The passphrase prompt does not reach agent sessions, so commits go in unsigned when it times out.
- Never push the local branch `backup/pre-scrub` or `refs/original`: they hold an account id that was taken out of the history.
