// Stand-ins for the tour: a few creatures of each zone to swim past, and the
// state the sample pill shows. Nothing here is saved.
import type { CreatureView, FociState, Genome, SpeciesView } from '../../bridge';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function genome(r: () => number, glow: boolean): Genome {
  return {
    size: 0.35 + r() * 0.4, speed: 0.4 + r() * 0.3, hue: 0.4 + r() * 0.2, saturation: 0.65 + r() * 0.2, pattern: r() * 0.5,
    fins: 0.3 + r() * 0.5, tail: 0.3 + r() * 0.5, eyes: 0.4 + r() * 0.3, glow: glow ? 0.6 + r() * 0.3 : r() * 0.15, schooling: 0.3 + r() * 0.4, bite: 0.1,
  };
}

const creature = (id: number, s: SpeciesView, r: () => number): CreatureView => ({
  id, species: s.id, rarity: s.rarity, genome: genome(r, s.glow), generation: 1, founder: true, bornAt: 0, traits: [], family: id, name: null,
});

/** Up to `n` creatures from a zone (falling back to shallower ones), stable per zone. */
export function zoneCreatures(species: SpeciesView[], zone: number, n = 6): CreatureView[] {
  const r = rng(zone * 7919 + 17);
  let pool = species.filter((s) => s.zone === zone && s.kind !== 'whale' && s.kind !== 'shark');
  if (pool.length < 3) pool = species.filter((s) => s.zone <= zone && s.zone >= zone - 1);
  if (!pool.length) return [];
  return Array.from({ length: n }, (_, i) => creature(1000 + zone * 100 + i, pool[(i + zone) % pool.length]!, r));
}

/** The creature the tour's egg hatches: something that glows down here. */
export function hatchling(species: SpeciesView[], zone: number): CreatureView | null {
  const rank = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const here = species.filter((x) => x.zone === zone).sort((a, b) => Number(b.glow) - Number(a.glow) || rank.indexOf(b.rarity) - rank.indexOf(a.rarity));
  // The rarest glowing one, short of legendary: a taste, not the jackpot.
  const s = here.find((x) => x.rarity !== 'legendary') ?? here[0] ?? species[0];
  return s ? creature(9001, s, rng(4242)) : null;
}

/** The sample pill: today's goal, a little over half done. */
export const SAMPLE_STATE: FociState = {
  glow: { d: 0, phase: 'focus' },
  session: null,
  activity: null,
  today: { day: '', focusedMs: 74 * 60_000, quality: 1, targetMinutes: 120, sessions: 2, streakDays: 1 },
  pinned: false,
  alarms: [],
  aiReady: false,
  quiet: false,
  recentGoals: [],
  workMinutes: 50,
  recap: null,
};

/** Four windows and two goals, with what foci really says about each pair
 *  (`cargo run -p foci-core --example verdict`). */
export const GOALS = ['Ship the Rust parser', 'Clear my inbox'] as const;
type Verdict = [tone: 'onTask' | 'neutral' | 'offTask', why: string];
const FREE: Verdict = ['neutral', 'Free for four minutes, then the glow warms'];
const FEED: Verdict = ['offTask', 'Pulls away from any goal like yours'];
export const WINDOWS: { app: string; what: string; says: Record<(typeof GOALS)[number], Verdict> }[] = [
  { app: 'VS Code', what: 'parser.rs', says: { 'Ship the Rust parser': ['onTask', 'Fits your goal'], 'Clear my inbox': FREE } },
  { app: 'YouTube', what: 'Rust lifetimes explained', says: { 'Ship the Rust parser': ['onTask', 'About “rust”, like your goal'], 'Clear my inbox': FREE } },
  { app: 'Gmail', what: 'Inbox', says: { 'Ship the Rust parser': FREE, 'Clear my inbox': ['onTask', 'Fits your goal'] } },
  { app: 'Reddit', what: 'r/funny', says: { 'Ship the Rust parser': FEED, 'Clear my inbox': FEED } },
];

/** Seconds off task → drift, roughly as the engine does it: nothing for 15 s,
 *  half at a minute, full at 2½. */
export function driftAfter(sec: number): number {
  if (sec <= 15) return 0;
  if (sec <= 60) return (0.5 * (sec - 15)) / 45;
  return Math.min(1, 0.5 + (0.5 * (sec - 60)) / 90);
}
