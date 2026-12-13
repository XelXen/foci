// The Deep's catalog for the browser side (mock bridge, gallery, previews), read
// from the same config/reef.toml the Rust core embeds, so there is one source.
import raw from '../../../config/reef.toml?raw';

type Val = string | number | boolean | string[] | number[];
type Table = Record<string, Val>;

/** Just enough TOML for reef.toml: key = value, [[array]] tables, # comments. */
export function parseReef(src: string): { root: Table; zones: Table[]; species: Table[]; decor: Table[] } {
  const root: Table = {};
  const lists: Record<string, Table[]> = { zones: [], species: [], decor: [] };
  let cur: Table = root;
  for (const line0 of src.split(/\r?\n/)) {
    const line = line0.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) continue;
    const sec = /^\[\[(\w+)\]\]$/.exec(line);
    if (sec) {
      cur = {};
      (lists[sec[1] ?? ''] ??= []).push(cur);
      continue;
    }
    const kv = /^(\w+)\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    const [, k = '', v = ''] = kv;
    cur[k] = JSON.parse(v.replace(/^'(.*)'$/, '"$1"')) as Val;
  }
  return { root, zones: lists.zones ?? [], species: lists.species ?? [], decor: lists.decor ?? [] };
}

const parsed = parseReef(raw);

export interface CatSpecies { id: string; name: string; zone: string; rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'; kind: string; colors: string[]; glow: boolean; blurb: string }
export interface CatZone { id: string; name: string; hours: number; depth: number }
export interface CatDecor { id: string; name: string; price: number }

export const SPECIES: CatSpecies[] = parsed.species.map((s) => ({
  id: String(s.id), name: String(s.name), zone: String(s.zone), rarity: s.rarity as CatSpecies['rarity'], kind: String(s.kind),
  colors: (s.colors as string[]) ?? ['#ffffff', '#ffffff'], glow: s.glow === true, blurb: String(s.blurb),
}));
export const ZONES: CatZone[] = parsed.zones.map((z) => ({ id: String(z.id), name: String(z.name), hours: Number(z.hours), depth: Number(z.depth) }));
export const DECOR: CatDecor[] = parsed.decor.map((d) => ({ id: String(d.id), name: String(d.name), price: Number(d.price) }));
export const PITY = Number(parsed.root.pity ?? 10);
const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
const PEARLS = (parsed.root.pearls as unknown as number[] | undefined) ?? [4, 8, 20, 50, 150];
/** Pearls for a hatch, as the core pays them: full for a new species, half (rounded up) for a repeat. */
export function hatchPearls(rarity: CatSpecies['rarity'], isNew: boolean): number {
  const base = Number(PEARLS[RARITIES.indexOf(rarity)] ?? 0);
  return isNew ? base : Math.ceil(base / 2);
}

export function zoneIndex(hours: number): number {
  let i = 0;
  ZONES.forEach((z, k) => {
    if (hours >= z.hours) i = k;
  });
  return i;
}

export function depthM(hours: number): number {
  const i = zoneIndex(hours);
  const z = ZONES[i];
  const n = ZONES[i + 1];
  if (!z) return 0;
  if (!n) return z.depth;
  return z.depth + Math.min(1, Math.max(0, (hours - z.hours) / (n.hours - z.hours))) * (n.depth - z.depth);
}
