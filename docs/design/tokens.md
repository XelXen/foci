# Design tokens and components

The panel's design system (ADR 0008). Source of truth: `ui/src/design/system.css`
(tokens and component classes), `ui/src/design/tokens.ts` (springs, rarity colours)
and `ui/src/components/ui.tsx` (React primitives). Build new UI only from these.

## Tokens
| Group | Values |
|---|---|
| Spacing (4-pt) | `--s1` 4 · `--s2` 8 · `--s3` 12 · `--s4` 16 · `--s5` 20 · `--s6` 24 |
| Radii | `--r-sm` 12 (buttons, inputs) · `--r-md` 16 (large buttons, tiles) · `--r-lg` 20 (surfaces) · `--r-xl` 26 (sheets) · `--r-full` |
| Ink | `--ink-1` text · `--ink-2` secondary · `--ink-3` tertiary/labels · `--ink-4` disabled, tracks · `--hair` hairlines |
| Surfaces | `--surf-1` cards · `--surf-2` controls · `--surf-3` selected pill |
| Accents | green (focus, primary) · ocean (breaks, depth) · violet (rarity, decor) · gold (rewards, quests) · coral (drift, alerts) · teal (pearls) · amber (streak) |
| Charts | `--chart-on` / `--chart-off`: two series side by side (focused, drifting), told apart by people who see red and green alike too. One series uses green |
| Rarity | common `#c9d2de` · uncommon `#22d683` · rare `#4da3ff` · epic `#b48cff` · legendary `#ffc53d` |

## Type ramp (6 steps)
`t-h1` 22/600 · `t-h2` 16/600 (section titles) ·
`t-body` 14/400 · `t-sub` 13/450 · `t-label` 12/500 · `t-micro` 11/600 uppercase (eyebrows only).
Numbers are tabular everywhere (`t-num`).

## Motion
Springs in `tokens.ts`: `snappy` (controls: segmented pill, toggle, tab indicator),
`smooth` (bars, rings, settling content), `bouncy` (celebrations, checkmarks),
`sheet` (sheets, screens, hero states). Tabs slide in the direction of travel;
lists stagger in; numbers roll (`Num`); rewards burst (`Burst`). Buttons press
down onto a 3 px lip. Reduced motion stills the tank and the egg.

## Components
`Button` (primary · secondary · ghost · gold · ocean · danger; sm/md/lg; icon-only) ·
`Segmented` · `Toggle` · `Bar` · `Ring` · `Num` · `Sheet` · `Burst` · `TabBar` ·
CSS: `.surface` (`--hero`, `--break`), `.input` (`--sm`, `--quiet`), `.chip2` (+ tones),
`.dot[data-c]` (work, beside it, not work), `.row2`, `.stat`, `.rarity--*`. Icons: lucide (ISC), 13–20 px, stroke 1.9–2.3.

## Rules
- One primary action per view (green). Gold means a reward to collect.
- Colour carries state or identity, always with a label or icon beside it.
- Content updates in place; layout changes only follow the user's own taps.
