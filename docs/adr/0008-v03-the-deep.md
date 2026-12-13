# ADR 0008: v0.3 — a design system, "The Deep", and a focus super-app

- Status: accepted (owner direction, 2026-12-12)
- Supersedes parts of: PLAN.md §0 principles 4 ("do few things perfectly") and 5 ("color only for state"), §1.10–1.11 (tree as the game)

## Context
The owner reviewed v0.2 and asked for three things, in their words: the UI "doesn't look polished … so many inconsistencies", the interactivity and animation are weak; the game "is not addictive enough — it should be the core highlight … much more immersive … not just a growing tree"; and the app "looks like a basic timer app … a super-app that gets you addicted to being productive".

Audit of v0.2's panel: eight text sizes between 10.5 and 17 px; the same grey chip for primary, secondary and toggles; three tick rows decorating one column; glyph icons (⚙, ×); a grey heatmap that reads as noise; every card the same weight, so nothing leads; no feedback on press; one entrance animation for the whole panel.

## Decision
1. **Design system "foci 2"** (`ui/src/design/system.css`, `docs/design/tokens.md`): a 4-pt spacing scale, a 7-step type ramp, radii 8/12/16/20/26, an ink scale, an accent palette (focus green plus ocean, violet, gold and coral for the game and categories, and a rarity scale), one icon set (lucide, ISC), tactile buttons with a pressed lip, segmented controls and a tab bar with a sliding indicator, toggles, progress rings and bars, sheets and toasts. Motion: four named springs, press scale, directional tab transitions, staggered lists, rolling numbers and celebration bursts.
2. **The Deep** replaces the tree as the game. Focus builds a living ocean:
   - each completed work block hatches a creature; odds rise with block length and focus quality (low drift); a pity counter guarantees a rare within 10 hatches;
   - ~40 species across 7 depth zones; lifetime focus hours set your depth (Sunlit Shallows → The Trench); a field guide shows what you have found;
   - the tank is alive (procedural creatures, light, particles) and clouds over while you drift during a session;
   - pearls (from hatches, duplicates, quests and streaks) buy decorations only. **Nothing you buy hatches a creature or makes you go deeper** (property-tested, like the tree's economy before it);
   - XP and levels, daily quests (three per day, deterministic from the date), achievements, and streak shields earned every 7 days (never bought).
   - **the tank evolves** (owner suggestion: zero-player evolution games). Every creature carries a genome (size, speed, hue, saturation, pattern, fins, tail, eyes, glow, schooling). Each 20 focused minutes feeds one birth: two fit parents of a species breed (uniform crossover, small mutations, rare macro-mutations such as albino or giant). Selection follows the zone: bright, fast creatures thrive in the sunlit shallows, glowing, big-eyed ones in the dark. Hatched founders never leave; when the tank is over 36, the least fit offspring swim off to the open ocean. The simulation runs once per block in foci-core (pure, seeded), never continuously.
3. **Super-app features**: focus modes (Pomodoro 25, Deep 50, Flow 90, custom), tasks with block estimates that sessions advance, an inbox (the parking lot) that turns thoughts into tasks, reminders, insights (focus by hour, week, records), a session reflection, guided breaks (breathing), and opt-in synthesized soundscapes (rain, waves, brown noise).

The tree's code and data stay (the store keeps `tree_state`, Dew converts to pearls once), but the panel no longer shows it.

## What does not change (PROMPT.md §8 still binds)
Nothing is blocked; nothing modal appears during focus unless the user opened it; sounds play only when the user turns them on; no screenshots; local-only mode unchanged; native windows never animate; content the user is looking at never jumps (live numbers update in place; layout changes only follow the user's own taps).

## Performance
Idle budget unchanged. Animation runs only while the panel is visible: the tank's canvas loop stops when the panel hides (surface events), and reduced motion freezes the tank to a still frame. A soundscape is different: the user turned it on to focus with it, so it keeps playing after the panel closes, and stops when they turn it off or the session ends. It never starts by itself. No infinite CSS animations anywhere (ADR 0006).

## Consequences
- More surface area: new migration (4), new commands, a larger mock bridge, new baselines.
- The website and thumbnail still show the tree; they need a pass for The Deep.
