// The living tank. Creatures wander, school by gene, chase food you drop and
// scatter when you tap. Runs only while the tank is on screen (ADR 0006/0008).
import type { CreatureView, Genome } from '../bridge';
import { drawCreature } from './creatures';
import { palette, type Palette } from './paint';
import { ZONE_LOOK, floorY, makeMotes, paintDecor, paintMurk, paintPlants, paintRays, paintStatic, stepMotes, type Mote } from './world';

const BASE: Record<string, number> = { fish: 26, school: 13, puffer: 24, jelly: 26, ray: 44, eel: 50, seahorse: 22, crab: 22, star: 20, octopus: 32, squid: 36, nautilus: 26, turtle: 40, whale: 92, shark: 72, angler: 30 };
const FLOOR = new Set(['crab', 'star']);
const FLOAT = new Set(['jelly', 'seahorse', 'nautilus']);

export interface SpeciesLook { kind: string; colors: string[] }

interface Agent {
  id: number; species: string; kind: string; g: Genome; p: Palette; L: number; seed: number;
  x: number; y: number; vx: number; vy: number; face: number; tx: number; ty: number; retarget: number; born: number;
}

interface Food { x: number; y: number; vy: number }

export interface World {
  zone: number;
  creatures: CreatureView[];
  species: Record<string, SpeciesLook>;
  decor: string[];
  murk: number;
}

export class Tank {
  private ctx: CanvasRenderingContext2D;
  private cache = document.createElement('canvas');
  private W = 0;
  private H = 0;
  private dpr = 1;
  private agents: Agent[] = [];
  private food: Food[] = [];
  private motes: Mote[] = [];
  private world: World = { zone: 0, creatures: [], species: {}, decor: [], murk: 0 };
  private raf = 0;
  private last = 0;
  private t = 0;
  private spot: { id: number; until: number } | null = null;
  private seeded = false;
  selected: number | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d');
    if (!c) throw new Error('no 2d context');
    this.ctx = c;
  }

  resize(w: number, h: number) {
    const first = this.W === 0;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(1, Math.round(w));
    this.H = Math.max(1, Math.round(h));
    this.canvas.width = this.W * this.dpr;
    this.canvas.height = this.H * this.dpr;
    this.repaintStatic();
    this.motes = makeMotes(this.W, this.H, this.look);
    for (const a of this.agents) {
      if (first) this.place(a);
      this.clampInto(a);
    }
  }

  private get look() {
    return ZONE_LOOK[Math.min(ZONE_LOOK.length - 1, Math.max(0, this.world.zone))] ?? ZONE_LOOK[0];
  }

  private repaintStatic() {
    this.cache.width = this.W * this.dpr;
    this.cache.height = this.H * this.dpr;
    const c = this.cache.getContext('2d');
    if (!c) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    paintStatic(c, this.W, this.H, this.look);
  }

  setWorld(w: World) {
    const zoneChanged = w.zone !== this.world.zone;
    this.world = w;
    if (zoneChanged && this.W) {
      this.repaintStatic();
      this.motes = makeMotes(this.W, this.H, this.look);
    }
    const keep = new Map(this.agents.map((a) => [a.id, a]));
    const first = !this.seeded;
    this.seeded = true;
    this.agents = w.creatures.map((c) => {
      const a = keep.get(c.id) ?? this.spawn(c);
      if (first) a.born = -10; // already living here: no hatch-in
      return a;
    });
  }

  private spawn(c: CreatureView): Agent {
    const sp = this.world.species[c.species] ?? { kind: 'fish', colors: ['#88ccff', '#ffffff'] };
    const seed = (c.id * 9301 + 49297) % 233280 / 233280;
    const L = (BASE[sp.kind] ?? 26) * (0.65 + c.genome.size * 0.7);
    const a: Agent = { id: c.id, species: c.species, kind: sp.kind, g: c.genome, p: palette(sp.colors, c.genome), L, seed: seed * 100, x: 0, y: 0, vx: (seed - 0.5) * 20, vy: 0, face: seed > 0.5 ? 1 : -1, tx: 0, ty: 0, retarget: 0, born: this.t };
    if (this.W) this.place(a);
    return a;
  }

  /** A starting spot spread across the tank, stable per creature. */
  private place(a: Agent) {
    const f = (a.seed / 100) % 1;
    a.x = this.W * (0.08 + f * 0.84);
    a.y = FLOOR.has(a.kind) ? floorY(a.x, this.H) - a.L * 0.22 : this.H * (0.14 + ((f * 7.31) % 1) * 0.6);
    a.tx = a.x;
    a.ty = a.y;
    this.clampInto(a);
  }

  private clampInto(a: Agent) {
    a.x = Math.min(this.W - 10, Math.max(10, a.x));
    a.y = Math.min(floorY(a.x, this.H) - a.L * 0.22, Math.max(14, a.y));
  }

  spotlight(id: number) {
    this.spot = { id, until: this.t + 5 };
    const a = this.agents.find((x) => x.id === id);
    if (a) {
      a.x = this.W / 2;
      a.y = this.H * 0.45;
      a.born = this.t;
    }
  }

  /** The creature under a point, if any (CSS pixels). */
  pick(x: number, y: number): number | null {
    let best: Agent | null = null;
    let bd = Infinity;
    for (const a of this.agents) {
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < Math.max(16, a.L * 0.6) && d < bd) {
        best = a;
        bd = d;
      }
    }
    return best?.id ?? null;
  }

  /** Tap on open water: a pinch of food, and a startle for anyone too close. */
  feed(x: number, y: number) {
    for (let i = 0; i < 3; i++) this.food.push({ x: x + (i - 1) * 6, y: y + i * 3, vy: 10 + i * 3 });
    for (const a of this.agents) {
      const dx = a.x - x, dy = a.y - y, d = Math.hypot(dx, dy);
      if (d < 50 && d > 0 && !FLOOR.has(a.kind)) {
        a.vx += (dx / d) * 90;
        a.vy += (dy / d) * 60;
      }
    }
    if (this.food.length > 18) this.food.splice(0, this.food.length - 18);
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** One still frame (reduced motion, or a hidden panel being prepared). */
  still() {
    this.step(0);
    this.draw();
  }

  private step(dt: number) {
    this.t += dt;
    const slow = 1 - this.world.murk * 0.5;
    for (const f of this.food) {
      f.y = Math.min(floorY(f.x, this.H) - 2, f.y + f.vy * dt);
    }
    for (const a of this.agents) {
      if (FLOOR.has(a.kind)) this.walk(a, dt);
      else this.swim(a, dt, slow);
    }
  }

  private walk(a: Agent, dt: number) {
    if (a.kind === 'star') return;
    a.retarget -= dt;
    if (a.retarget <= 0) {
      a.tx = Math.min(this.W - 20, Math.max(20, a.x + (Math.random() - 0.5) * 120));
      a.retarget = 3 + Math.random() * 5;
    }
    const dx = a.tx - a.x;
    a.vx = Math.abs(dx) > 2 ? Math.sign(dx) * 14 : 0;
    a.x += a.vx * dt;
    a.y = floorY(a.x, this.H) - a.L * 0.22;
  }

  private swim(a: Agent, dt: number, slow: number) {
    const float = FLOAT.has(a.kind);
    const big = a.L > 60;
    const max = (float ? 8 : 16 + a.g.speed * 38) * (big ? 0.55 : 1) * slow;
    a.retarget -= dt;
    let tx = a.tx, ty = a.ty;
    const food = this.nearestFood(a);
    if (food && !float) {
      tx = food.x;
      ty = food.y;
      if (Math.hypot(food.x - a.x, food.y - a.y) < a.L * 0.4) this.food.splice(this.food.indexOf(food), 1);
    } else if (a.retarget <= 0) {
      const deep = a.g.glow > 0.5 ? 0.35 : 0;
      a.tx = this.W * (0.06 + Math.random() * 0.88);
      a.ty = this.H * (0.12 + deep + Math.random() * (0.55 - deep));
      a.retarget = 3 + Math.random() * 6;
    }
    let ax = 0, ay = 0;
    const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy) || 1;
    ax += (dx / d) * max - a.vx;
    ay += (dy / d) * max * 0.6 - a.vy;
    // schooling with kin, separation from everyone
    let n = 0, cx = 0, cy = 0, vx = 0, vy = 0;
    for (const b of this.agents) {
      if (b === a) continue;
      const ex = b.x - a.x, ey = b.y - a.y, e = Math.hypot(ex, ey);
      if (e < (a.L + b.L) * 0.45 && e > 0) {
        ax -= (ex / e) * 30;
        ay -= (ey / e) * 30;
      }
      if (b.species === a.species && e < 70) {
        n++;
        cx += b.x;
        cy += b.y;
        vx += b.vx;
        vy += b.vy;
      }
    }
    if (n) {
      const k = a.g.schooling;
      ax += ((cx / n - a.x) * 0.6 + (vx / n - a.vx)) * k;
      ay += ((cy / n - a.y) * 0.6 + (vy / n - a.vy)) * k;
    }
    const resp = float ? 0.6 : 1.6;
    a.vx += ax * resp * dt;
    a.vy += ay * resp * dt;
    if (float) a.vy += Math.sin(this.t * 1.6 + a.seed) * 4 * dt;
    const sp = Math.hypot(a.vx, a.vy);
    const cap = max * 2.2;
    if (sp > cap) {
      a.vx *= cap / sp;
      a.vy *= cap / sp;
    }
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    if (a.x < 10 || a.x > this.W - 10) a.vx *= -0.6;
    this.clampInto(a);
    if (Math.abs(a.vx) > 3) a.face = a.vx > 0 ? 1 : -1;
  }

  private nearestFood(a: Agent): Food | null {
    let best: Food | null = null;
    let bd = 150;
    for (const f of this.food) {
      const d = Math.hypot(f.x - a.x, f.y - a.y);
      if (d < bd) {
        best = f;
        bd = d;
      }
    }
    return best;
  }

  private draw() {
    const { ctx, W, H, t } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.cache, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    paintRays(ctx, W, H, this.look, t);
    paintDecor(ctx, W, H, this.world.decor, t);
    paintPlants(ctx, W, H, this.look, t);
    const order = [...this.agents].sort((a, b) => b.L - a.L);
    for (const a of order) this.drawAgent(a);
    ctx.fillStyle = '#e8c37a';
    for (const f of this.food) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    stepMotes(ctx, this.motes, H, this.raf ? 1 / 60 : 0, t);
    paintMurk(ctx, W, H, this.world.murk, t);
  }

  private drawAgent(a: Agent) {
    const { ctx, t } = this;
    // Newcomers grow in; a still frame (reduced motion) shows everyone full size.
    const grow = this.raf ? Math.min(1, (t - a.born) / 0.8) : 1;
    const s = grow < 1 ? 0.3 + 0.7 * (1 - (1 - grow) ** 3) : 1;
    ctx.save();
    ctx.translate(a.x, a.y);
    if (this.spot?.id === a.id && t < this.spot.until) {
      const k = (this.spot.until - t) / 5;
      ctx.strokeStyle = `rgba(255,230,150,${0.7 * k})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, a.L * (0.7 + 0.15 * Math.sin(t * 6)), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.selected === a.id) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, a.L * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const tilt = FLOOR.has(a.kind) || FLOAT.has(a.kind) ? 0 : Math.max(-0.4, Math.min(0.4, Math.atan2(a.vy, Math.abs(a.vx) + 1) * 0.6));
    ctx.scale(a.face * s, s);
    ctx.rotate(tilt);
    const beat = Math.min(1, Math.hypot(a.vx, a.vy) / 25 + 0.25);
    if (a.kind === 'school') {
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(Math.cos(i * 2.4 + a.seed) * a.L * 1.4 + Math.sin(t + i) * 2, Math.sin(i * 1.7 + a.seed) * a.L * 0.9);
        drawCreature(ctx, { kind: 'school', L: a.L, g: a.g, p: a.p, t: t + i * 0.3, seed: a.seed + i, beat });
        ctx.restore();
      }
    } else {
      drawCreature(ctx, { kind: a.kind, L: a.L, g: a.g, p: a.p, t, seed: a.seed, beat });
    }
    ctx.restore();
  }
}
