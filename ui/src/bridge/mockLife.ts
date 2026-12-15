// The mock side of the living Deep (ADR 0009): families, names and a chronicle
// for the gallery and Playwright. Deterministic; the rules live in Rust.
import type * as B from './bindings';
import { SPECIES } from './reefCatalog';

type Creature = B.CreatureView_Serialize;
type Entry = B.ChronicleView_Serialize;

const NAMES = ['Pip', 'Moss', 'Coral', 'Juno', 'Nox', 'Tove', 'Kit', 'Isla', 'Bram', 'Wren', 'Echo', 'Fig', 'Hale', 'Lumi', 'Otto', 'Suki'];
const MUTANTS: Record<string, string> = { teeth: 'Chomp', luminous: 'Lantern', giant: 'Atlas', tiny: 'Button', swift: 'Dart', albino: 'Ghost', recolored: 'Prism' };

/** Founders get names and their own family; the young join an earlier founder's line. */
export function settle(tank: Creature[], hunters: boolean): Creature[] {
  const founders = tank.filter((c) => c.founder);
  let named = 0;
  return tank.map((c, i) => {
    if (c.founder) return { ...c, family: c.id, name: NAMES[named++ % NAMES.length] ?? null };
    // Most of the tank descends from a few strong lines; the young share their founder's species.
    const head = founders[[0, 0, 1, 0, 2, 1][i % 6] ?? 0] ?? founders[0];
    const young = { ...c, family: head?.id ?? c.id, species: head?.species ?? c.species, rarity: head?.rarity ?? c.rarity, name: null as string | null };
    if (hunters && i === 4) {
      young.genome = { ...young.genome, bite: 0.82 };
      young.traits = ['teeth', ...young.traits];
      young.name = MUTANTS.teeth ?? null;
    }
    return young;
  });
}

const spName = (id: string) => SPECIES.find((s) => s.id === id)?.name ?? id;
/** "A Sunny Tang", or "One of the Glass Minnows" for a school. */
const one = (id: string) => (SPECIES.find((s) => s.id === id)?.kind === 'school' ? `One of the ${spName(id)}` : `A ${spName(id)}`);

export function families(tank: Creature[]): B.FamilyView[] {
  const out = new Map<number, B.FamilyView>();
  for (const c of tank) {
    const head = tank.find((x) => x.id === c.family);
    const f = out.get(c.family) ?? {
      id: c.family, name: head?.name ?? 'A founder', species: head?.species ?? c.species, alive: 0, ever: 0, generations: 0, hunters: 0, founderHere: !!head, census: [],
    };
    f.alive += 1;
    f.generations = Math.max(f.generations, c.generation);
    if (c.genome.bite >= 0.5) f.hunters += 1;
    out.set(c.family, f);
  }
  const fams = [...out.values()].sort((a, b) => b.alive - a.alive || a.id - b.id);
  // A believable recent history: each line grew into its size, the largest with a dip.
  return fams.map((f, k) => ({
    ...f,
    ever: f.alive + f.generations * 2,
    census: Array.from({ length: 12 }, (_, i) => (i < k ? 0 : Math.max(1, Math.round(f.alive * (0.3 + 0.7 * (i / 11)) + (k === 0 && i > 5 && i < 9 ? -2 : 0) + (k === 1 && i > 3 && i < 8 ? 2 : 0) + (i === 10 ? [-2, 1, 0, 0][k] ?? 0 : 0))))),
  }));
}

export function chronicle(tank: Creature[], blocks: number): Entry[] {
  const fams = families(tank);
  const [a, b, c] = fams;
  if (!a) return [];
  const e = (block: number, kind: string, text: string, family: number | null = null, creature: number | null = null): Entry => ({ block, at: Date.parse('2026-12-12T15:00:00Z') - (blocks - block) * 3_600_000, kind, text, family, creature });
  const hunter = tank.find((x) => x.genome.bite >= 0.5 && !x.founder);
  const out: Entry[] = [
    e(blocks, 'hatch', `${tank[0]?.name ?? a.name} the ${spName(tank[0]?.species ?? a.species)} hatched and founded a family.`, tank[0]?.family ?? a.id, tank[0]?.id ?? null),
    e(blocks, 'births', `${Math.min(4, a.alive)} young born: ${Math.min(3, a.alive)} to ${a.name}${b ? `, 1 to ${b.name}` : ''}.`),
  ];
  const hf = fams.find((f) => f.id === hunter?.family);
  const prey = fams.find((f) => f.id !== hf?.id);
  if (hunter && hf) {
    out.push(e(blocks - 1, 'hunt', `${hf.name}'s hunters caught 2 of ${prey?.name ?? 'another'}'s family.`, hf.id));
    out.push(e(blocks - 2, 'first', `${one(hunter.species)} was born with teeth in ${hf.name}'s family. Call it ${hunter.name ?? 'Chomp'}. The first hunter your tank ever grew.`, hf.id, hunter.id));
  }
  if (b) out.push(e(blocks - 2, 'boom', `${b.name}'s family doubled to ${b.alive}.`, b.id));
  if (c) out.push(e(blocks - 3, 'collapse', `${c.name}'s line is down to ${c.name} alone.`, c.id));
  out.push(e(blocks - 3, 'murk', 'The water clouded while you drifted, so food was scarce.'));
  out.push(e(blocks - 4, 'lead', `${a.name}'s family is now the largest in the tank, with ${a.alive}.`, a.id));
  return out;
}

/** What a fresh hatch tells: the newcomer, then the block's news (a mutant, a hunt). */
export function story(c: Creature, tank: Creature[], block: number): Entry[] {
  const fams = families(tank);
  const big = fams.find((f) => f.id !== c.family);
  const at = Date.now();
  const out: Entry[] = [{ block, at, kind: 'hatch', text: `${c.name ?? 'A newcomer'} the ${spName(c.species)} hatched and founded a family.`, family: c.family, creature: c.id }];
  if (!big) return out;
  const kid = tank.find((x) => x.family === big.id && !x.founder);
  if (kid) out.push({ block, at, kind: 'mutant', text: `${one(kid.species)} was born swift in ${big.name}'s family. Call it Dart.`, family: big.id, creature: kid.id });
  out.push({ block, at, kind: 'boom', text: `${big.name}'s family doubled to ${big.alive + 2}.`, family: big.id, creature: null });
  const hf = fams.find((f) => f.hunters > 0);
  const prey = fams.find((f) => f.id !== hf?.id && f.id !== c.family);
  if (hf && prey) out.push({ block, at, kind: 'hunt', text: `${hf.name}'s hunters caught 2 of ${prey.name}'s family.`, family: hf.id, creature: null });
  out.push({ block, at, kind: 'births', text: `3 young born: 3 to ${big.name}.`, family: null, creature: null });
  return out;
}

/** The whole tank's size per block: the families' lines plus a few that died out. */
export function tide(tank: Creature[]): number[] {
  const fams = families(tank);
  return Array.from({ length: 12 }, (_, i) => fams.reduce((s, f) => s + (f.census[i] ?? 0), 0) + (i < 6 ? 3 - Math.floor(i / 2) : 0));
}
