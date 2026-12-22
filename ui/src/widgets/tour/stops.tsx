// What each tour step says, and how deep it is. The words are short on purpose:
// the scene above them is where you learn it, by trying it.
import type { ReactNode } from 'react';

export const TOUR = ['glow', 'decide', 'reach', 'teach', 'deep', 'privacy'] as const;
export type Stop = (typeof TOUR)[number];

export const STOPS: Record<Stop, { zone: number; title: string; body: ReactNode }> = {
  glow: {
    zone: 0,
    title: 'A light that shows your drift',
    body: (
      <>
        <p>The thin glow on the right edge of your screen is foci. <b>Green</b> means focused. Wander and it warms through <b>amber</b> to <b>red</b>; come back and it cools in seconds. <b>Soft blue</b> is rest: a break, or no session.</p>
        <p>Its shades flow slowly along the edge: only the overall colour counts. It never blocks, closes or hides anything.</p>
      </>
    ),
  },
  decide: {
    zone: 1,
    title: 'Your goal decides',
    body: (
      <>
        <p>Say what you're working on, and foci holds the app or site in front against it. The same page can be work for one goal and a detour from the next.</p>
        <p>A glance is free: the glow waits <b>15 seconds</b>. Walk away from the PC and the clock waits for you.</p>
      </>
    ),
  },
  reach: {
    zone: 2,
    title: 'Push against the edge',
    body: (
      <>
        <p>Push your mouse into the right edge near the glow and a <b>pill</b> slides out with your timer or today's goal. Click it for this panel, or press <kbd>Ctrl+Alt+F</kbd>.</p>
        <p>When a block ends, the pill comes out by itself for a moment. <b>Pin to edge</b> keeps it there.</p>
      </>
    ),
  },
  teach: {
    zone: 3,
    title: 'One tap when it gets it wrong',
    body: (
      <>
        <p>While you focus, this panel shows what foci sees and why. If that's wrong, tap <b>It's work</b> or <b>Not work</b>.</p>
        <p>foci keeps it in mind for goals like this one. <b>Always</b> makes it count for every goal, and Settings lists all you ever said.</p>
      </>
    ),
  },
  deep: {
    zone: 4,
    title: 'Every block hatches a creature',
    body: (
      <>
        <p>Finish a focus block and an egg hatches. Long, calm blocks hatch rarer things, and your focus hours take you deeper, where stranger things live.</p>
        <p>Your tank breeds and evolves on its own. <b>Pearls</b> buy decorations only.</p>
      </>
    ),
  },
  privacy: {
    zone: 5,
    title: 'Stays on this PC',
    body: (
      <>
        <p>What you do is stored only on this computer. No keystrokes, no screenshots, no recordings. Export or delete it any time in Settings.</p>
        <p>AI is <b>off</b> until you turn it on, and it can run on this PC too.</p>
      </>
    ),
  },
};
