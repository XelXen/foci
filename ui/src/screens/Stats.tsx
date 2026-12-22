// Stats: the last days, twelve weeks at a glance, where the time went, when you focus
// best, and every dive.
import { useEffect, useState } from 'react';
import type { Commands, DiveView, InsightsView } from '../bridge';
import { DiveShape } from '../components/Dive';
import { Num } from '../components/ui';
import { duration, shortDate } from '../design/format';
import { Hours, LastDays, Places, Weeks } from './charts';
import { MOODS } from './Reflect';
import './stats.css';

function Log({ dives, onOpen }: { dives: DiveView[]; onOpen: (d: DiveView) => void }) {
  return (
    <section className="surface" aria-label="Your dives">
      <div className="t-h2" style={{ marginBottom: 4 }}>Your dives</div>
      {dives.length === 0 && <p className="t-label">Finish a session and it shows up here, with how deep you went.</p>}
      <div className="rows">
        {dives.map((d) => {
          const mood = MOODS.find((m) => m.v === d.mood);
          return (
            <button key={d.id} type="button" className="log" onClick={() => onOpen(d)}>
              <span className="log__dive"><DiveShape depth={d.depth} /></span>
              <span className="grow">
                <span className="t-body ellipsis">{d.intent || 'Focus'}</span>
                <span className="t-label t-num">{shortDate(d.startedAt)}{d.deepMs >= 60_000 && ` · ${duration(d.deepMs)} deep`}</span>
              </span>
              {mood && <mood.icon size={16} color="var(--ink-2)" aria-label={mood.label} />}
              <span className="log__time t-body t-num">{duration(d.focusedMs)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** `open` is the dive on show: rating it changes the numbers here. */
export function Stats({ api, visible, open, onOpen }: { api: Commands; visible: boolean; open: DiveView | null; onOpen: (d: DiveView) => void }) {
  const [x, setX] = useState<InsightsView>();
  useEffect(() => {
    if (visible) void api.insights().then(setX).catch(() => undefined);
  }, [api, visible, open]);
  if (!x) return null;
  const felt = x.moods.reduce((a, b) => a + b, 0);
  return (
    <>
      <LastDays days={x.days} />
      <Weeks days={x.days} bestDayMs={x.bestDayMs} bestStreak={x.bestStreak} />
      {x.places.length > 0 && <Places places={x.places} />}
      <Hours by={x.byHour} />
      <Log dives={x.recent} onOpen={onOpen} />
      <div className="grid2">
        <div className="stat"><span className="stat__v"><Num value={x.lifetimeHours} format={(n) => n.toFixed(1)} /> h</span><span className="stat__k">Lifetime focus</span></div>
        <div className="stat"><span className="stat__v">{x.sessions}</span><span className="stat__k">{x.sessions === 1 ? 'Dive' : 'Dives'} in twelve weeks</span></div>
        <div className="stat" title="How little you drifted: the clearer, the rarer the hatch"><span className="stat__v">{Math.round(x.quality * 100)}%</span><span className="stat__k">Clear water, on average</span></div>
        <div className="stat"><span className="stat__v">{Math.round(x.longestBlockMin)} min</span><span className="stat__k">Longest block</span></div>
      </div>
      {felt > 0 && (
        <section className="surface felt" aria-label="How dives felt">
          <span className="t-label grow">How dives felt</span>
          {MOODS.map(({ v, icon: I, label }) => <span key={v} className="t-label t-num" title={label}><I size={16} aria-label={label} />{x.moods[v - 1] ?? 0}</span>)}
        </section>
      )}
    </>
  );
}
