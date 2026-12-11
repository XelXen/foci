// Canvas renderer for the core's TreeModel. Growth unfurls when new segments
// arrive; drift droops leaves and drains colour while the tree is on screen.
import { useEffect, useRef } from 'react';
import type { TreeView } from '../bridge';
import { oklch, tintOf } from './species';

type Props = { tree: TreeView; drift: number; width: number; height: number; reducedMotion?: boolean };

const UNFURL_MS = 1400;

export function TreeCanvas({ tree, drift, width, height, reducedMotion = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const seen = useRef(tree.segments.length);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const from = Math.min(seen.current, tree.segments.length);
    seen.current = tree.segments.length;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const p = reducedMotion || from === tree.segments.length ? 1 : Math.min(1, (now - t0) / UNFURL_MS);
      draw(ctx, tree, drift, width, height, dpr, from, easeOut(p));
      if (p < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [tree, drift, width, height, reducedMotion]);
  return <canvas ref={ref} style={{ width, height, display: 'block' }} role="img" aria-label={`Your tree: ${tree.stage}, ${Math.round(tree.vitality * 100)}% vitality`} />;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

function bounds(segs: number[][]) {
  let minX = -0.15, maxX = 0.15, maxY = 0.35;
  for (const s of segs) {
    minX = Math.min(minX, s[0]!, s[2]!);
    maxX = Math.max(maxX, s[0]!, s[2]!);
    maxY = Math.max(maxY, s[1]!, s[3]!);
  }
  return { minX, maxX, maxY };
}

export function draw(ctx: CanvasRenderingContext2D, tree: TreeView, drift: number, w: number, h: number, dpr: number, grownBefore: number, p: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const tint = tintOf(tree.species);
  const health = Math.min(tree.vitality, 1 - drift * 0.6);
  const ground = h - 18;
  const b = bounds(tree.segments);
  // The frame never shrinks below a sapling's size: young trees look small and
  // visibly grow into the card instead of being zoomed to fill it.
  const FRAME = 0.75;
  const scale = Math.min((w - 24) / Math.max(b.maxX - b.minX + 0.12, FRAME), (ground - 12) / Math.max(b.maxY + 0.06, FRAME));
  const cx = w / 2 - ((b.minX + b.maxX) / 2) * scale;
  const X = (x: number) => cx + x * scale;
  const Y = (y: number) => ground - y * scale;

  // Ground: the tick motif.
  const moss = tree.equipped.includes('ground.moss');
  ctx.fillStyle = moss ? oklch([0.85, 0.08, 150], 1, 0.5) : 'rgba(255,255,255,0.22)';
  for (let x = 12; x < w - 12; x += 4.25) ctx.fillRect(x, ground + 3, 1.25, moss ? 3 + ((x * 7) % 5) : 4);
  if (tree.equipped.includes('ground.pot')) {
    ctx.fillStyle = 'rgba(214,170,140,0.35)';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 30, ground + 1);
    ctx.lineTo(w / 2 + 30, ground + 1);
    ctx.lineTo(w / 2 + 22, ground + 16);
    ctx.lineTo(w / 2 - 22, ground + 16);
    ctx.fill();
  }
  if (tree.equipped.includes('ground.stone')) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (const [dx, r] of [[-44, 4], [-34, 3], [38, 5], [50, 3]] as const) {
      ctx.beginPath();
      ctx.ellipse(w / 2 + dx, ground + 2, r, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (tree.equipped.includes('weather.mist')) {
    const g = ctx.createLinearGradient(0, ground - 60, 0, ground);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = g;
    ctx.fillRect(0, ground - 60, w, 60);
  }

  if (tree.segments.length === 0) {
    // A seed: a small glowing ellipse on the ground.
    ctx.shadowColor = oklch(tint.leaf, health, 0.9);
    ctx.shadowBlur = 14;
    ctx.fillStyle = oklch(tint.wood, health, 0.95);
    ctx.beginPath();
    ctx.ellipse(w / 2, ground - 4, 6, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    return;
  }

  ctx.lineCap = 'round';
  ctx.shadowColor = oklch(tint.leaf, health, 0.35);
  ctx.shadowBlur = 6;
  tree.segments.forEach((s, i) => {
    const grow = i < grownBefore ? 1 : p;
    if (grow <= 0) return;
    const [x0, y0, x1, y1, width] = s as [number, number, number, number, number];
    ctx.strokeStyle = oklch(tint.wood, health, 0.55 + 0.4 / (1 + (s[5] ?? 0) * 0.3));
    ctx.lineWidth = Math.max(0.6, width * scale);
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y0));
    ctx.lineTo(X(x0 + (x1 - x0) * grow), Y(y0 + (y1 - y0) * grow));
    ctx.stroke();
  });

  const droop = drift * 6;
  ctx.shadowBlur = 8;
  for (const l of tree.leaves) {
    const [x, y, r, wilted] = l as [number, number, number, number];
    const rr = Math.max(1.2, r * scale) * (p < 1 ? p : 1);
    const sag = wilted ? 5 + droop * 1.5 : droop;
    ctx.fillStyle = wilted ? oklch([0.7, 0.03, 80], 0.3, 0.38) : oklch(tint.leaf, health, 0.62);
    ctx.shadowColor = wilted ? 'transparent' : oklch(tint.leaf, health, 0.6);
    ctx.beginPath();
    ctx.ellipse(X(x), Y(y) + sag, rr, rr * (wilted ? 0.6 : 0.85), wilted ? 0.6 : 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  if (tree.equipped.includes('companion.fireflies')) {
    ctx.fillStyle = 'rgba(255,240,170,0.85)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(X(Math.sin(i * 2.4) * (b.maxX - b.minX) * 0.5), Y(b.maxY * (0.3 + (i % 4) * 0.18)), 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (tree.equipped.includes('companion.bird') && tree.segments.length > 8) {
    const s = tree.segments[Math.floor(tree.segments.length * 0.6)]!;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(X(s[2]!), Y(s[3]!) - 4, 4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (tree.equipped.includes('weather.snow')) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 53) % w, (i * 97) % ground, 1.5, 1.5);
  }
}
