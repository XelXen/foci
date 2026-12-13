// Entry for site/deep.js: the app's own tank renderer and reef catalog, bundled
// for the website and the share thumbnail (no build step on the site itself).
// Build: node scripts/build-site.mjs. The genome helpers mirror
// crates/foci-core/src/reef/genes.rs (founder, child, traits, fitness).
import type { Genome } from '../ui/src/bridge';
import raw from '../config/reef.toml?raw';
import { PITY, SPECIES, ZONES, parseReef } from '../ui/src/bridge/reefCatalog';

export { Tank } from '../ui/src/deep/sim';
export { drawCreature } from '../ui/src/deep/creatures';
export { palette } from '../ui/src/deep/paint';
export { ZONE_LOOK, floorY, paintDecor, paintPlants, paintStatic } from '../ui/src/deep/world';
export { DECOR, PITY, SPECIES, ZONES, depthM, zoneIndex } from '../ui/src/bridge/reefCatalog';

export type Rand = () => number;

/** A small seeded generator (mulberry32), so pages and thumbnails are repeatable. */
export function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = ['size', 'speed', 'hue', 'saturation', 'pattern', 'fins', 'tail', 'eyes', 'glow', 'schooling'] as const;
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);

function gauss(r: Rand) {
  const u = Math.max(1e-12, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * r());
}

/** A hatched founder: species defaults with a little natural variation. */
export function founder(glowing: boolean, schooling: boolean, r: Rand): Genome {
  const g: Genome = { size: 0.5, speed: 0.5, hue: 0.5, saturation: 0.7, pattern: 0.1, fins: 0.5, tail: 0.5, eyes: 0.5, glow: 0.1, schooling: 0.5 };
  if (glowing) {
    g.glow = 0.75;
    g.eyes = 0.65;
  }
  if (schooling) g.schooling = 0.9;
  for (const k of KEYS) g[k] = clamp01(g[k] + gauss(r) * 0.05);
  return g;
}

/** Uniform crossover plus mutation; rarely a gene jumps (a macro-mutation). */
export function child(a: Genome, b: Genome, r: Rand): { genome: Genome; from: ('a' | 'b')[]; mutated: string[] } {
  const g = { ...a };
  const from: ('a' | 'b')[] = [];
  const mutated: string[] = [];
  for (const k of KEYS) {
    const pick = r() < 0.5 ? 'a' : 'b';
    let v = pick === 'a' ? a[k] : b[k];
    if (r() < 0.35) v += gauss(r) * 0.07;
    if (r() < 0.015) {
      v = r();
      mutated.push(k);
    }
    from.push(pick);
    g[k] = clamp01(v);
  }
  return { genome: g, from, mutated };
}

export function traits(g: Genome): string[] {
  const t: string[] = [];
  if (g.saturation < 0.12) t.push('albino');
  if (g.size > 0.9) t.push('giant');
  if (g.size < 0.1) t.push('tiny');
  if (g.glow > 0.92) t.push('luminous');
  if (g.speed > 0.92) t.push('swift');
  if (Math.abs(g.hue - 0.5) > 0.4) t.push('recolored');
  return t;
}

const root = parseReef(raw).root;
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export const RARITY_WEIGHTS = (root.rarity_weights as number[] | undefined) ?? [60, 26, 10, 3.4, 0.6];
export const PEARLS = (root.pearls as number[] | undefined) ?? [4, 8, 20, 50, 150];

/** Rarity weights for a block (crates/foci-core/src/reef/mod.rs rarity_weights). */
export function rarityWeights(minutes: number, quality: number, sinceRare: number): number[] {
  const len = Math.min(1.8, Math.max(0.4, minutes / 50));
  const lift = (0.4 + 1.2 * clamp01(quality)) * len;
  const w = RARITY_WEIGHTS.map((x, i) => (i >= 2 ? x * lift : x));
  if (sinceRare + 1 >= PITY) {
    w[0] = 0;
    w[1] = 0;
  }
  return w;
}

function pick(w: number[], r: Rand): number {
  const total = w.reduce((a, b) => a + (b > 0 ? b : 0), 0);
  let x = r() * total;
  for (let i = 0; i < w.length; i++) {
    const v = w[i] ?? 0;
    if (v <= 0) continue;
    x -= v;
    if (x <= 0) return i;
  }
  return 0;
}

/** One hatch for a diver who has reached zone `reached` (mod.rs hatch). */
export function hatch(reached: number, minutes: number, quality: number, sinceRare: number, r: Rand) {
  const zi = (id: string) => ZONES.findIndex((z) => z.id === id);
  const pool = SPECIES.filter((s) => zi(s.zone) <= reached);
  const w = rarityWeights(minutes, quality, sinceRare);
  RARITIES.forEach((rar, i) => {
    if (!pool.some((s) => s.rarity === rar)) w[i] = 0;
  });
  const rarity = RARITIES[pick(w, r)] ?? 'common';
  const cands = pool.filter((s) => s.rarity === rarity);
  const species = cands[pick(cands.map((s) => (zi(s.zone) === reached ? 2 : 1)), r)] ?? pool[0];
  const rank = RARITIES.indexOf(rarity);
  return { species, rarity, sinceRare: rank >= 2 ? 0 : sinceRare + 1, pearls: PEARLS[rank] ?? 0 };
}

/** How well a genome suits the water at `darkness` (0 sunlit … 1 trench). */
export function fitness(g: Genome, darkness: number): number {
  const d = clamp01(darkness), light = 1 - d;
  const score = light * (0.6 * g.saturation + 0.4 * g.speed) + d * (0.6 * g.glow + 0.4 * g.eyes) + 0.3 * (1 - Math.abs(g.size - 0.55) * 2);
  return Math.max(0.01, score);
}
