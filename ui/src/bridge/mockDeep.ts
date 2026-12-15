// The mock side of The Deep, tasks and insights: same contract as the Rust
// commands, deterministic data for the gallery and Playwright.
// `?deep=new|mid|abyss` picks a starting world; `?hatch=1` leaves a hatch unseen.
import type * as B from './bindings';
import { chronicle, families, settle, story, tide } from './mockLife';
import { DECOR, PITY, SPECIES, ZONES, depthM, hatchPearls, zoneIndex } from './reefCatalog';

type Deep = B.DeepView_Serialize;
type Creature = B.CreatureView_Serialize;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function genome(r: () => number, glow = false, school = false): B.GenomeView {
  const j = (v: number) => Math.min(1, Math.max(0, v + (r() - 0.5) * 0.18));
  return { size: j(0.5), speed: j(0.5), hue: j(0.5), saturation: j(0.72), pattern: j(r() < 0.5 ? 0.1 : 0.45), fins: j(0.5), tail: j(0.5), eyes: j(glow ? 0.65 : 0.5), glow: j(glow ? 0.78 : 0.08), schooling: j(school ? 0.9 : 0.4), bite: j(0.1) };
}

const traits = (g: B.GenomeView) => [g.saturation < 0.12 && 'albino', g.size > 0.9 && 'giant', g.size < 0.1 && 'tiny', g.glow > 0.92 && 'luminous', g.speed > 0.92 && 'swift', Math.abs(g.hue - 0.5) > 0.4 && 'recolored'].filter(Boolean) as string[];

const HOURS = { new: 0, mid: 26, abyss: 460 } as const;

function seedTank(hours: number, n: number): Creature[] {
  const r = rng(Math.round(hours * 13) + 7);
  const reach = zoneIndex(hours);
  const pool = SPECIES.filter((s) => ZONES.findIndex((z) => z.id === s.zone) <= reach);
  const out: Creature[] = [];
  for (let i = 0; i < n && pool.length; i++) {
    const s = pool[Math.floor(r() * pool.length)];
    if (!s) continue;
    const g = genome(r, s.glow, s.kind === 'school');
    const founder = i % 3 === 0 || i < 3;
    out.push({ id: n - i, species: s.id, rarity: s.rarity, genome: g, generation: founder ? 0 : 1 + Math.floor(r() * 4), founder, bornAt: Date.parse('2026-12-01T10:00:00Z') + i * 3_600_000, traits: traits(g), family: n - i, name: null });
  }
  return settle(out, hours > 10);
}

export function createMockDeep(phase: () => B.Phase) {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const preset = (q.get('deep') as keyof typeof HOURS | null) ?? 'mid';
  let hours: number = HOURS[preset] ?? HOURS.mid;
  let tank = seedTank(hours, preset === 'new' ? 0 : preset === 'abyss' ? 30 : 14);
  let pearls = preset === 'new' ? 0 : 180;
  let xp = Math.round(hours * 70);
  let claimed: number[] = [];
  const owned = new Set<string>(preset === 'new' ? [] : ['decor.anemone', 'decor.lantern']);
  const placed = new Set<string>(owned);
  let nextId = 1000;
  let unseen: B.HatchView_Serialize | null = null;
  let tasks: B.TaskView[] = preset === 'new' ? [] : [
    { id: 1, title: 'Draft the launch post', estBlocks: 3, doneBlocks: 1, done: false, active: false },
    { id: 2, title: 'Review the onboarding PR', estBlocks: 1, doneBlocks: 0, done: false, active: false },
    { id: 3, title: 'Inbox zero', estBlocks: 1, doneBlocks: 1, done: true, active: false },
  ];
  const facts = { minutes: preset === 'new' ? 0 : 80, blocks: preset === 'new' ? 0 : 2, tasks: preset === 'new' ? 0 : 1 };
  const listeners = new Set<(h: B.HatchView_Serialize) => void>();

  const level = () => {
    let l = 1;
    let left = xp;
    const need = (n: number) => Math.round(60 * n ** 1.35);
    while (left >= need(l)) {
      left -= need(l);
      l++;
    }
    return { level: l, into: left, need: need(l) };
  };

  const quests = (): B.Quest[] => [
    { slot: 0, id: 'minutes', title: 'Focus for 60 minutes', icon: 'timer', target: 60, progress: Math.min(60, facts.minutes), pearls: 10, xp: 20 },
    { slot: 1, id: 'blocks', title: 'Finish 2 blocks', icon: 'layers', target: 2, progress: Math.min(2, facts.blocks), pearls: 10, xp: 20 },
    { slot: 2, id: 'tasks', title: 'Check off 2 tasks', icon: 'check', target: 2, progress: Math.min(2, facts.tasks), pearls: 15, xp: 30 },
  ];

  const view = (): Deep => {
    const l = level();
    const found = (id: string) => tank.filter((c) => c.species === id).length;
    return {
      zone: zoneIndex(hours),
      zones: ZONES,
      depthM: depthM(hours),
      hours,
      level: l.level,
      xpInto: l.into,
      xpNeed: l.need,
      pearls,
      streak: preset === 'new' ? 0 : 6,
      bestStreak: preset === 'new' ? 0 : 12,
      shields: preset === 'new' ? 0 : 1,
      goldenEggs: 0,
      sinceRare: 3,
      pity: PITY,
      tank,
      species: SPECIES.map((s) => ({ ...s, zone: ZONES.findIndex((z) => z.id === s.zone), found: found(s.id) })),
      quests: quests(),
      claimed,
      achievements: [
        { id: 'first-hatch', title: 'First Dive', detail: 'Hatch your first creature', icon: 'egg', progress: tank.length ? 1 : 0, target: 1 },
        { id: 'hours-10', title: 'Getting Wet', detail: 'Focus for 10 hours', icon: 'droplet', progress: Math.min(10, Math.floor(hours)), target: 10 },
        { id: 'hours-100', title: 'Deep Diver', detail: 'Focus for 100 hours', icon: 'anchor', progress: Math.min(100, Math.floor(hours)), target: 100 },
        { id: 'species-10', title: 'Naturalist', detail: 'Discover 10 species', icon: 'book', progress: Math.min(10, new Set(tank.map((c) => c.species)).size), target: 10 },
        { id: 'streak-7', title: 'Tidal', detail: 'Keep a 7-day streak', icon: 'flame', progress: preset === 'new' ? 0 : 7, target: 7 },
        { id: 'legend', title: 'Myth Made Real', detail: 'Hatch a legendary', icon: 'crown', progress: 0, target: 1 },
      ],
      decor: DECOR.map((d) => ({ ...d, owned: owned.has(d.id), placed: placed.has(d.id) })),
      generations: Math.max(0, ...tank.map((c) => c.generation)),
      departed: preset === 'abyss' ? 9 : 0,
      shopOpen: phase() !== 'focus',
      unseen,
      families: families(tank),
      tide: tide(tank),
      chronicle: chronicle(tank, Math.round(hours * 2)),
    };
  };

  const hatch = (minutes = 25): B.HatchView_Serialize => {
    const r = rng(nextId * 31);
    const reach = zoneIndex(hours);
    const pool = SPECIES.filter((s) => ZONES.findIndex((z) => z.id === s.zone) <= reach);
    const s = pool[Math.floor(r() * pool.length)] ?? SPECIES[0];
    if (!s) throw new Error('empty catalog');
    const g = genome(r, s.glow, s.kind === 'school');
    const isNew = !tank.some((c) => c.species === s.id);
    const c: Creature = { id: nextId++, species: s.id, rarity: s.rarity, genome: g, generation: 0, founder: true, bornAt: Date.now(), traits: traits(g), family: nextId - 1, name: ['Ziggy', 'Nell', 'Rook', 'Mabel'][nextId % 4] ?? 'Ziggy' };
    const before = level().level;
    tank = [c, ...tank];
    hours += minutes / 60;
    xp += minutes;
    const p = hatchPearls(s.rarity, isNew);
    pearls += p;
    facts.blocks += 1;
    facts.minutes += minutes;
    const after = level().level;
    unseen = { creature: c, isNew, pearls: p, xp: minutes, levelUp: after > before ? after : null, golden: false, births: tank.length > 3 ? 3 : 0, departures: 0, newZone: null, story: story(c, tank, Math.round(hours * 2)) };
    listeners.forEach((f) => unseen && f(unseen));
    return unseen;
  };
  if (q.has('hatch')) hatch(50);

  const api = {
    getDeep: async () => view(),
    ackHatch: async () => void (unseen = null),
    claimQuest: async (slot: number) => {
      const qq = quests().find((x) => x.slot === slot);
      if (!qq || qq.progress < qq.target || claimed.includes(slot)) throw new Error('not done yet');
      claimed = [...claimed, slot];
      pearls += qq.pearls;
      xp += qq.xp;
      return view();
    },
    buyDecor: async (id: string) => {
      const d = DECOR.find((x) => x.id === id);
      if (phase() === 'focus') throw new Error('The shop opens outside focus.');
      if (!d || pearls < d.price) throw new Error('not enough pearls');
      pearls -= d.price;
      owned.add(id);
      placed.add(id);
      return view();
    },
    placeDecor: async (id: string, on: boolean) => {
      if (!owned.has(id)) throw new Error('not yours yet');
      if (on) placed.add(id);
      else placed.delete(id);
      return view();
    },
    creature: async (id: number | null) => tank.find((c) => c.id === id) ?? null,
    tasks: async () => tasks,
    addTask: async (title: string, estBlocks: number) => {
      if (title.trim()) tasks = [...tasks.filter((t) => !t.done), { id: nextId++, title: title.trim(), estBlocks: Math.max(1, estBlocks), doneBlocks: 0, done: false, active: false }, ...tasks.filter((t) => t.done)];
      return tasks;
    },
    updateTask: async (id: number | null, title: string, estBlocks: number) => (tasks = tasks.map((t) => (t.id === id ? { ...t, title, estBlocks } : t))),
    completeTask: async (id: number | null, done: boolean) => {
      const was = tasks.find((t) => t.id === id)?.done;
      if (was !== done) facts.tasks += done ? 1 : -1;
      tasks = tasks.map((t) => (t.id === id ? { ...t, done } : t));
      tasks = [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)];
      return tasks;
    },
    deleteTask: async (id: number | null) => (tasks = tasks.filter((t) => t.id !== id)),
    reorderTasks: async (ids: (number | null)[]) => (tasks = [...ids.map((i) => tasks.find((t) => t.id === i)).filter((t): t is B.TaskView => !!t), ...tasks.filter((t) => !ids.includes(t.id))]),
    setMood: async () => undefined,
    insights: async (): Promise<B.InsightsView_Serialize> => {
      const r = rng(99);
      const empty = preset === 'new';
      const hour = Array.from({ length: 24 }, (_, h) => (empty ? 0 : Math.max(0, Math.round(Math.sin(((h - 7) / 12) * Math.PI) * 140 + (h === 10 ? 80 : 0) + r() * 30 - 15))));
      return {
        byHour: hour.map((v, h) => (h < 7 || h > 21 ? 0 : v)),
        byWeekday: empty ? [0, 0, 0, 0, 0, 0, 0] : [310, 280, 355, 240, 260, 90, 40],
        // Fractional, as the core sends them (ms / 60 000).
        week: empty ? [0, 0, 0, 0, 0, 0, 0] : [95.38333, 120, 64, 150, 110, 30, facts.minutes],
        lastWeek: empty ? [0, 0, 0, 0, 0, 0, 0] : [80, 90, 100, 70, 120, 20, 10],
        lifetimeHours: hours,
        sessions: empty ? 0 : 48,
        quality: empty ? 0 : 0.82,
        bestDayMs: empty ? 0 : 4.6 * 3_600_000,
        bestStreak: empty ? 0 : 12,
        longestBlockMin: empty ? 0 : 90,
        moods: empty ? [0, 0, 0, 0] : [2, 6, 18, 11],
        recent: empty ? [] : [
          { id: 3, intent: 'Fix the login bug', startedAt: Date.parse('2026-12-10T09:10:00Z'), focusedMs: 52 * 60_000, quality: 0.91, mood: 4, summary: null },
          { id: 2, intent: 'Write the release notes', startedAt: Date.parse('2026-12-09T14:00:00Z'), focusedMs: 38 * 60_000, quality: 0.74, mood: 3, summary: null },
          { id: 1, intent: 'Read the RFC', startedAt: Date.parse('2026-12-09T10:30:00Z'), focusedMs: 25 * 60_000, quality: 0.55, mood: 2, summary: null },
        ],
      };
    },
  };
  return { api, hatch, onHatch: (f: (h: B.HatchView_Serialize) => void) => (listeners.add(f), () => void listeners.delete(f)), markActive: (task: number | null) => (tasks = tasks.map((t) => ({ ...t, active: t.id === task }))) };
}
