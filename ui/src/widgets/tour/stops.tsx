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
        <p>The thin glow on the right edge of your screen is foci. <b>Green</b> means focused. Wander and it warms through <b>amber</b> to <b>red</b>; come back and it cools in seconds. <b>Soft blue</b> is a break.</p>
        <p>Its shades flow slowly along the edge: only the overall colour counts. It never blocks, closes or hides anything.</p>
      </>
    ),
  },
  decide: {
    zone: 1,
    title: 'It looks at the window in front',
    body: (
      <>
        <p>You say what you're working on; foci checks the app or site in front against that goal. A tutorial can be work. Social feeds usually aren't.</p>
        <p>A glance is free: drift starts after <b>15 seconds</b>. Step away for 2 minutes and it pauses.</p>
      </>
    ),
  },
  reach: {
    zone: 2,
    title: 'Push against the edge',
    body: (
      <>
        <p>Push your mouse into the right edge near the glow and a <b>pill</b> slides out with your timer or today's goal. Click it for this panel.</p>
        <p>Or press <span className="mono">Ctrl+Alt+F</span>. <b>Pin to edge</b> keeps the pill out while you work.</p>
      </>
    ),
  },
  teach: {
    zone: 3,
    title: 'One tap when it guesses wrong',
    body: (
      <>
        <p>The panel always shows what foci thinks you're doing. If it's wrong, tap <b>It's work</b>, <b>Not work</b> or <b>Neutral</b>.</p>
        <p>It remembers that app or site from then on.</p>
      </>
    ),
  },
  deep: {
    zone: 4,
    title: 'Every block hatches a creature',
    body: (
      <>
        <p>Finish a focus block and an egg hatches. Longer, cleaner blocks hatch rarer things, and your focus hours take you deeper, where stranger things live.</p>
        <p>Your tank breeds and evolves on its own. <b>Pearls</b> buy decorations only.</p>
      </>
    ),
  },
  privacy: {
    zone: 5,
    title: 'Stays on this PC',
    body: (
      <>
        <p>What you do is stored only on this computer. No keystrokes, no screenshots. Export or delete it any time in Settings.</p>
        <p>AI is <b>off</b> until you add a key. Even then, <b>Local-only AI</b> keeps titles and addresses away from the cloud.</p>
      </>
    ),
  },
};
