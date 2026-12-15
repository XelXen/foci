// The tide of families (ADR 0009): who filled your tank, block by block. A
// stacked area: the largest lines at the bottom, the rest folded into "Others".
// Names sit on the bands (direct labels); a hover line reads out any block.
import { useMemo, useState } from 'react';
import type { FamilyView } from '../bridge';

/** Four family hues, validated for the dark panel (OKLCH L .48–.70, CVD ΔE ≥ 15). */
const HUES = ['#338ced', '#d28e05', '#9887ef', '#00a888'];
export const OTHERS = '#4a5466';

/** Colour follows the family, not its rank: a family keeps its slot while it is shown. */
export function familyColors(families: FamilyView[]): Map<number, string> {
  const shown = families.slice(0, HUES.length).map((f) => f.id).sort((a, b) => a - b);
  const out = new Map<number, string>();
  const used = new Set<number>();
  for (const id of shown) {
    let slot = Math.abs(Math.round(id)) % HUES.length;
    while (used.has(slot)) slot = (slot + 1) % HUES.length;
    used.add(slot);
    out.set(id, HUES[slot] ?? OTHERS);
  }
  return out;
}

type Pt = [number, number];

/** A monotone cubic through the points (no overshoot, so bands never cross). */
function curve(p: Pt[], move: boolean): string {
  const n = p.length;
  const first = p[0];
  if (!first) return '';
  let d = move ? `M${first[0].toFixed(1)},${first[1].toFixed(1)}` : `L${first[0].toFixed(1)},${first[1].toFixed(1)}`;
  if (n < 2) return d;
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = p[i] ?? first, b = p[i + 1] ?? first;
    m.push((b[1] - a[1]) / (b[0] - a[0] || 1));
  }
  const t: number[] = p.map((_, i) => (i === 0 ? (m[0] ?? 0) : i === n - 1 ? (m[n - 2] ?? 0) : ((m[i - 1] ?? 0) * (m[i] ?? 0) <= 0 ? 0 : ((m[i - 1] ?? 0) + (m[i] ?? 0)) / 2)));
  for (let i = 0; i < n - 1; i++) {
    const mi = m[i] ?? 0;
    if (mi === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = (t[i] ?? 0) / mi, b = (t[i + 1] ?? 0) / mi, s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * mi; t[i + 1] = k * b * mi; }
  }
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i] ?? first, [x1, y1] = p[i + 1] ?? first, h = (x1 - x0) / 3;
    d += `C${(x0 + h).toFixed(1)},${(y0 + (t[i] ?? 0) * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - (t[i + 1] ?? 0) * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

const W = 344, H = 156, L = 4, R = 86, T = 10, B = 22;

export function Tide({ families, tide, colors }: { families: FamilyView[]; tide: number[]; colors: Map<number, string> }) {
  const [hover, setHover] = useState<number | null>(null);
  const model = useMemo(() => {
    const n = tide.length;
    const top = families.filter((f) => colors.has(f.id)).sort((a, b) => b.alive - a.alive);
    const at = (arr: number[], i: number) => arr[arr.length - n + i] ?? 0;
    const bands = top.map((f) => ({ id: f.id, name: f.name, color: colors.get(f.id) ?? OTHERS, v: Array.from({ length: n }, (_, i) => at(f.census, i)) }));
    const others = Array.from({ length: n }, (_, i) => Math.max(0, (tide[i] ?? 0) - bands.reduce((s, b) => s + (b.v[i] ?? 0), 0)));
    if (others.some((v) => v > 0)) bands.push({ id: -1, name: 'Others', color: OTHERS, v: others });
    const max = Math.max(4, ...tide);
    const x = (i: number) => L + (n < 2 ? 0 : (i / (n - 1)) * (W - L - R));
    const y = (v: number) => T + (1 - v / max) * (H - T - B);
    const stacks: number[][] = [Array.from({ length: n }, () => 0)];
    for (const b of bands) stacks.push((stacks.at(-1) ?? []).map((v, i) => v + (b.v[i] ?? 0)));
    const shapes = bands.map((b, k) => {
      const lo = stacks[k] ?? [], hi = stacks[k + 1] ?? [];
      const upper = hi.map((v, i): Pt => [x(i), y(v)]), lower = lo.map((v, i): Pt => [x(i), y(v)]).reverse();
      return { ...b, lo, hi, d: `${curve(upper, true)} ${curve(lower, false)}Z`, edge: curve(upper, true) };
    });
    // Direct labels at the right end, on bands thick enough to hold one, kept apart.
    const labels = shapes
      .map((s) => ({ s, mid: (y(s.lo[n - 1] ?? 0) + y(s.hi[n - 1] ?? 0)) / 2, thick: y(s.lo[n - 1] ?? 0) - y(s.hi[n - 1] ?? 0) }))
      .filter((l) => l.thick >= 9 && l.s.id !== -1)
      .sort((a, b) => a.mid - b.mid);
    for (let i = 1; i < labels.length; i++) {
      const prev = labels[i - 1], cur = labels[i];
      if (prev && cur && cur.mid - prev.mid < 14) cur.mid = prev.mid + 14;
    }
    return { n, x, y, shapes, labels, max };
  }, [families, tide, colors]);

  const { n, x, y, shapes, labels, max } = model;
  if (n < 2) return <p className="t-label tide__empty">The tide fills in as you finish blocks: each one adds a slice.</p>;
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))));
  };
  const hx = hover === null ? 0 : x(hover);
  return (
    <div className="tide">
      <svg viewBox={`0 0 ${W} ${H}`} className="tide__svg" role="img" onPointerMove={pick} onPointerLeave={() => setHover(null)}
        aria-label={`Families over the last ${n} blocks. ${shapes.map((s) => `${s.name}: ${s.v.join(', ')}`).join('. ')}`}>
        <defs>
          {shapes.map((s) => (
            <linearGradient key={s.id} id={`tide-${s.id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity={0.95} />
              <stop offset="1" stopColor={s.color} stopOpacity={0.62} />
            </linearGradient>
          ))}
        </defs>
        {[0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} className="tide__grid" />
            <text x={W - R + 4} y={y(max * f) + 3} className="tide__tick">{Math.round(max * f)}</text>
          </g>
        ))}
        {shapes.map((s) => <path key={s.id} d={s.d} fill={`url(#tide-${s.id})`} />)}
        {shapes.map((s) => <path key={`e${s.id}`} d={s.edge} className="tide__edge" />)}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="tide__base" />
        <text x={L} y={H - 6} className="tide__tick">{n - 1} blocks ago</text>
        <text x={W - R} y={H - 6} className="tide__tick" textAnchor="end">now</text>
        {labels.map(({ s, mid }) => (
          <g key={s.id} transform={`translate(${W - R + 30},${mid})`}>
            <circle cx={-8} cy={-0.5} r={3.5} fill={s.color} />
            <text className="tide__name" y={3.5}>{s.name.length > 9 ? `${s.name.slice(0, 8)}…` : s.name}</text>
          </g>
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={T - 4} y2={y(0)} className="tide__cross" />
            {shapes.map((s) => (s.v[hover] ?? 0) > 0 && <circle key={s.id} cx={hx} cy={y(s.hi[hover] ?? 0)} r={3} fill={s.color} stroke="#0d1724" strokeWidth={2} />)}
          </g>
        )}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </svg>
      {hover !== null && (
        <div className="tide__tip" style={{ left: `${(hx / W) * 100}%`, transform: `translateX(${hover > n / 2 ? '-104%' : '4%'})` }}>
          <div className="tide__tiphead">{hover === n - 1 ? 'After this block' : `${n - 1 - hover} ${n - 1 - hover === 1 ? 'block' : 'blocks'} ago`}</div>
          {[...shapes].reverse().map((s) => (
            <div key={s.id} className="tide__row"><i style={{ background: s.color }} />{s.name}<b>{s.v[hover] ?? 0}</b></div>
          ))}
          <div className="tide__row tide__total">In the tank<b>{shapes.reduce((t, s) => t + (s.v[hover] ?? 0), 0)}</b></div>
        </div>
      )}
    </div>
  );
}
