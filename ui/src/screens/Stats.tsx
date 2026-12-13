// Stats: this week against last, when you focus best, and your records.
import { Frown, Laugh, Meh, Smile } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Commands, InsightsView } from '../bridge';
import { Num } from '../components/ui';
import { duration } from '../design/format';

/** Minutes from the core are fractional (ms / 60 000): show whole minutes, "1h 12m" past an hour. */
const mins = (m: number) => duration(m * 60_000);

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MOODS = [
  { v: 1, icon: Frown, label: 'Rough' },
  { v: 2, icon: Meh, label: 'Okay' },
  { v: 3, icon: Smile, label: 'Good' },
  { v: 4, icon: Laugh, label: 'Great' },
];

/** This week (green) against last week (grey), minutes per day, with hover. */
function Week({ week, last }: { week: number[]; last: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 340, H = 120, base = H - 18;
  const max = Math.max(30, ...week, ...last);
  const slot = W / 7;
  const bw = 12;
  const h = (v: number) => (v / max) * (base - 8);
  const bar = (x: number, v: number) => {
    const hh = Math.max(v > 0 ? 3 : 0, h(v));
    const r = Math.min(4, hh);
    return `M${x},${base} V${base - hh + r} Q${x},${base - hh} ${x + r},${base - hh} H${x + bw - r} Q${x + bw},${base - hh} ${x + bw},${base - hh + r} V${base} Z`;
  };
  const tot = week.reduce((a, b) => a + b, 0);
  const prev = last.reduce((a, b) => a + b, 0);
  const delta = prev ? Math.round(((tot - prev) / prev) * 100) : null;
  const tip = hover === null ? null : { d: DAYS[hover], a: week[hover] ?? 0, b: last[hover] ?? 0 };
  return (
    <section className="surface" aria-label="This week">
      <div className="spread">
        <span className="t-h2">This week</span>
        {delta !== null && <span className={`chip2 ${delta >= 0 ? 'chip2--green' : 'chip2--coral'}`}>{delta >= 0 ? '+' : ''}{delta}% vs last week</span>}
      </div>
      <div className="t-display" style={{ fontSize: 34, margin: '8px 0 2px' }}>{duration(tot * 60_000)}</div>
      <div className="hstack t-label" style={{ gap: 12, marginBottom: 6 }}>
        <span className="hstack" style={{ gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--green)' }} />This week</span>
        <span className="hstack" style={{ gap: 5 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: 'rgba(255,255,255,0.22)' }} />Last week</span>
        <span className="grow" />
        {tip && <span className="t-num" style={{ color: 'var(--ink-1)' }}>{tip.d}: {mins(tip.a)} · last week {mins(tip.b)}</span>}
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Minutes focused per day, this week and last week" onPointerLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={base + 0.5} y2={base + 0.5} stroke="rgba(255,255,255,0.1)" />
        {DAYS.map((d, i) => {
          const x = i * slot + slot / 2;
          return (
            <g key={d} onPointerEnter={() => setHover(i)} opacity={hover === null || hover === i ? 1 : 0.55}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              <path d={bar(x - bw - 1, last[i] ?? 0)} fill="rgba(255,255,255,0.22)" />
              <path d={bar(x + 1, week[i] ?? 0)} fill="var(--green)" />
              <text x={x} y={H - 3} textAnchor="middle" fontSize={10.5} fill="var(--ink-3)" fontWeight={500}>{d}</text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <thead><tr><th>Day</th><th>This week (min)</th><th>Last week (min)</th></tr></thead>
        <tbody>{DAYS.map((d, i) => <tr key={d}><td>{d}</td><td>{Math.round(week[i] ?? 0)}</td><td>{Math.round(last[i] ?? 0)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Hours({ by }: { by: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...by);
  const peak = by.indexOf(Math.max(...by));
  const any = by.some((v) => v > 0);
  return (
    <section className="surface" aria-label="When you focus">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">When you focus</span>
        <span className="t-label t-num">{hover !== null ? `${hover}:00 · ${mins(by[hover] ?? 0)}` : any ? `Peak ${peak}:00–${peak + 1}:00` : 'No sessions yet'}</span>
      </div>
      <div className="heat" role="img" aria-label="Minutes focused by hour of day" onPointerLeave={() => setHover(null)}>
        {by.map((v, h) => (
          <i key={h} onPointerEnter={() => setHover(h)} style={{ height: `${Math.max(4, (v / max) * 100)}%`, opacity: v ? 0.3 + 0.7 * (v / max) : 0.12, background: v ? undefined : 'var(--ink-4)' }} />
        ))}
      </div>
      <div className="spread t-label" style={{ marginTop: 6, fontSize: 10.5 }}><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
    </section>
  );
}

export function Stats({ api }: { api: Commands }) {
  const [x, setX] = useState<InsightsView>();
  useEffect(() => void api.insights(60).then(setX).catch(() => undefined), [api]);
  if (!x) return null;
  const moodTotal = x.moods.reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="grid3">
        <div className="stat"><span className="stat__v"><Num value={x.lifetimeHours} format={(n) => n.toFixed(1)} /> h</span><span className="stat__k">Lifetime focus</span></div>
        <div className="stat"><span className="stat__v"><Num value={x.sessions} /></span><span className="stat__k">Sessions</span></div>
        <div className="stat"><span className="stat__v"><Num value={x.quality * 100} />%</span><span className="stat__k">Focus quality</span></div>
      </div>
      <Week week={x.week} last={x.lastWeek} />
      <Hours by={x.byHour} />
      <div className="grid2">
        <div className="stat"><span className="stat__v">{duration(x.bestDayMs)}</span><span className="stat__k">Best day</span></div>
        <div className="stat"><span className="stat__v">{Math.round(x.longestBlockMin)} min</span><span className="stat__k">Longest block</span></div>
        <div className="stat"><span className="stat__v">{x.bestStreak} days</span><span className="stat__k">Best streak</span></div>
        <div className="stat">
          <span className="stat__v hstack" style={{ gap: 8 }}>
            {MOODS.map(({ v, icon: I, label }) => (
              <span key={v} className="hstack" style={{ gap: 2, fontSize: 13 }} title={`${label}: ${x.moods[v - 1] ?? 0}`}><I size={15} color="var(--ink-2)" />{x.moods[v - 1] ?? 0}</span>
            ))}
          </span>
          <span className="stat__k">{moodTotal ? 'How sessions felt' : 'Rate a session to see moods'}</span>
        </div>
      </div>
      {x.recent.length > 0 && (
        <section className="surface" aria-label="Recent sessions">
          <div className="t-h2" style={{ marginBottom: 4 }}>Recent</div>
          <div className="rows">
            {x.recent.slice(0, 8).map((r) => {
              const M = MOODS.find((m) => m.v === r.mood)?.icon;
              return (
                <div key={r.id} className="row2">
                  <div className="grow">
                    <div className="t-body ellipsis">{r.intent}</div>
                    <div className="t-label t-num">{new Date(r.startedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {Math.round(r.quality * 100)}% quality</div>
                  </div>
                  {M && <M size={16} color="var(--ink-2)" />}
                  <span className="t-body t-num">{duration(r.focusedMs)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
