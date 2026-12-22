// The charts in Stats. Each says in one line what you point at, and has a table or a
// sentence for people who can't see it.
import { useState } from 'react';
import type { DayStat, PlaceStat } from '../bridge';
import { duration, plural, shortDate, weekday } from '../design/format';

/** Minutes from the core are fractional: whole minutes, "1h 12m" past an hour. */
const mins = (m: number) => duration(m * 60_000);
const date = (day: string) => new Date(`${day}T12:00:00`);

function Key({ color, children }: { color: string; children: string }) {
  return <span className="key"><i style={{ background: color }} />{children}</span>;
}

/** A column with a rounded top. */
const column = (x: number, base: number, w: number, h: number) => {
  const r = Math.min(4, h);
  return `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + w - r}Q${x + w},${base - h} ${x + w},${base - h + r}V${base}Z`;
};

/** The last seven days against the seven before, with the daily goal. */
export function LastDays({ days }: { days: DayStat[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const min = (d: DayStat | undefined) => (d?.focusedMs ?? 0) / 60_000;
  const week = days.slice(-7);
  const before = days.slice(-14, -7).map(min);
  const goal = week.at(-1)?.targetMinutes ?? 0;
  const total = week.reduce((n, d) => n + min(d), 0);
  const was = before.reduce((a, b) => a + b, 0);
  const delta = was ? Math.round(((total - was) / was) * 100) : null;
  const [W, H, base, bar] = [340, 124, 106, 12];
  const max = Math.max(30, goal, ...week.map(min), ...before);
  const y = (v: number) => (v ? Math.max(3, (v / max) * (base - 12)) : 0);
  const name = (i: number) => (i === 6 ? 'Today' : weekday(date(week[i]?.day ?? '2026-01-01')));
  return (
    <section className="surface" aria-label="Last 7 days">
      <div className="spread">
        <span className="t-h2">Last 7 days</span>
        {delta !== null && <span className={`chip2 ${delta >= 0 ? 'chip2--green' : ''}`}>{delta >= 0 ? '+' : ''}{delta}% on the week before</span>}
      </div>
      <div className="figure">{mins(total)}</div>
      <div className="chart__line t-label">
        {hover === null ? <><Key color="var(--green)">Last 7 days</Key><Key color="var(--ink-4)">Week before</Key></> : (
          <span className="t-num ink-1">{name(hover)}: {mins(min(week[hover]))} · week before {mins(before[hover] ?? 0)}</span>
        )}
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Focus per day" onPointerLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={base + 0.5} y2={base + 0.5} stroke="var(--hair)" />
        {week.map((d, i) => {
          const x = (i + 0.5) * (W / 7);
          return (
            <g key={d.day} onPointerEnter={() => setHover(i)} opacity={hover === null || hover === i ? 1 : 0.5}>
              <rect x={i * (W / 7)} y={0} width={W / 7} height={H} fill="transparent" />
              {before[i] ? <path d={column(x - bar - 1, base, bar, y(before[i] ?? 0))} fill="var(--ink-4)" /> : null}
              {d.focusedMs > 0 && <path d={column(x + 1, base, bar, y(min(d)))} fill="var(--green)" />}
              <text x={x} y={H - 3} textAnchor="middle" className="chart__tick" data-on={i === 6 || undefined}>{name(i)}</text>
            </g>
          );
        })}
        {goal > 0 && (
          <>
            <line x1={0} x2={W} y1={base - y(goal)} y2={base - y(goal)} className="chart__goal" />
            <text x={W} y={base - y(goal) - 4} textAnchor="end" className="chart__tick">Goal {mins(goal)}</text>
          </>
        )}
      </svg>
      <table className="sr-only">
        <thead><tr><th>Day</th><th>Focused</th><th>Week before</th><th>Goal</th></tr></thead>
        <tbody>{week.map((d, i) => <tr key={d.day}><td>{name(i)}</td><td>{mins(min(d))}</td><td>{mins(before[i] ?? 0)}</td><td>{mins(d.targetMinutes)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

/** How much of the day's goal was met, in five steps of one colour. */
const step = (d: DayStat) => {
  const share = d.targetMinutes ? d.focusedMs / (d.targetMinutes * 60_000) : 0;
  return share <= 0 ? 0 : share < 0.34 ? 1 : share < 0.67 ? 2 : share < 1 ? 3 : 4;
};

export function Weeks({ days, bestDayMs, bestStreak }: { days: DayStat[]; bestDayMs: number; bestStreak: number }) {
  const [hover, setHover] = useState<DayStat | null>(null);
  const met = days.filter((d) => step(d) === 4).length;
  // Weeks are columns, Monday on top.
  const row = (d: DayStat) => (date(d.day).getDay() + 6) % 7;
  const lead = days[0] ? row(days[0]) : 0;
  const tell = hover && `${shortDate(date(hover.day))}: ${duration(hover.focusedMs)}`;
  return (
    <section className="surface" aria-label="Twelve weeks">
      <div className="spread">
        <span className="t-h2">Twelve weeks</span>
        <span className="t-label t-num">{tell ?? ''}</span>
      </div>
      <div className="weeks">
        <div className="weeks__days t-label" aria-hidden><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
        <div className="weeks__grid" role="img" aria-label={`Focus on each of the last ${days.length} days. The goal was met on ${met}.`} onPointerLeave={() => setHover(null)}>
          {days.map((d, i) => <i key={d.day} data-s={step(d)} style={i === 0 ? { gridRowStart: lead + 1 } : undefined} onPointerEnter={() => setHover(d)} />)}
        </div>
        <dl className="weeks__facts">
          <div><dd>{plural(met, 'day')}</dd><dt>at your goal</dt></div>
          <div><dd>{duration(bestDayMs)}</dd><dt>best day</dt></div>
          <div><dd>{plural(bestStreak, 'day')}</dd><dt>longest streak</dt></div>
        </dl>
      </div>
      <div className="weeks__key t-label" aria-hidden>Less{[0, 1, 2, 3, 4].map((s) => <i key={s} data-s={s} />)}Goal met</div>
    </section>
  );
}

export function Hours({ by }: { by: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...by);
  const peak = by.indexOf(Math.max(...by));
  const any = by.some((v) => v > 0);
  const best = `Best from ${peak}:00 to ${peak + 1}:00`;
  return (
    <section className="surface" aria-label="When you focus">
      <div className="spread" style={{ marginBottom: 12 }}>
        <span className="t-h2">When you focus</span>
        <span className="t-label t-num">{hover !== null ? `${hover}:00 · ${mins(by[hover] ?? 0)}` : any ? best : 'No sessions yet'}</span>
      </div>
      <div className="hours" role="img" aria-label={any ? `Focus by hour of day. ${best}.` : 'No sessions yet'} onPointerLeave={() => setHover(null)}>
        {by.map((v, h) => <span key={h} onPointerEnter={() => setHover(h)} data-on={(any && h === peak) || h === hover || undefined}><i style={{ height: `${v ? Math.max(5, (v / max) * 100) : 0}%` }} /></span>)}
      </div>
      <div className="hours__ticks t-label"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span></div>
    </section>
  );
}

/** Where the time went, the longest first: focused, then drifting. */
export function Places({ places }: { places: PlaceStat[] }) {
  const [hover, setHover] = useState<PlaceStat | null>(null);
  const max = Math.max(1, ...places.map((p) => p.onMs + p.offMs));
  return (
    <section className="surface" aria-label="Where the time went">
      <div className="t-h2">Where the time went</div>
      <div className="chart__line t-label">
        {hover ? <span className="t-num ink-1 ellipsis">{hover.name}: {duration(hover.onMs)} focused, {duration(hover.offMs)} drifting</span>
          : <><Key color="var(--chart-on)">Focused</Key><Key color="var(--chart-off)">Drifting</Key><span className="grow" />Last 7 days</>}
      </div>
      <div className="places" onPointerLeave={() => setHover(null)}>
        {places.map((p) => (
          <div key={p.name} className="places__row" onPointerEnter={() => setHover(p)}>
            <span className="t-sub ellipsis">{p.name}</span>
            <span className="places__bar" aria-hidden>
              {p.onMs > 0 && <i style={{ width: `${(p.onMs / max) * 100}%`, background: 'var(--chart-on)' }} />}
              {p.offMs > 0 && <i style={{ width: `${(p.offMs / max) * 100}%`, background: 'var(--chart-off)' }} />}
            </span>
            <span className="t-label t-num">{duration(p.onMs + p.offMs)}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <thead><tr><th>Place</th><th>Focused</th><th>Drifting</th></tr></thead>
        <tbody>{places.map((p) => <tr key={p.name}><td>{p.name}</td><td>{duration(p.onMs)}</td><td>{duration(p.offMs)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}
