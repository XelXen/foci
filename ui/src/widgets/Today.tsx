// Today's goal + a 12-week heatmap. Both read the same daily aggregates.
import { useEffect, useState } from 'react';
import type { Commands, DayView, FociState } from '../bridge';
import { clamp01, duration } from '../design/format';
import { Ticks } from '../components/Ticks';
import { Card } from './Card';

const WEEKS = 20;

export function Today({ s, api }: { s: FociState; api: Commands }) {
  const [days, setDays] = useState<DayView[]>([]);
  const t = s.today;
  useEffect(() => void api.history(WEEKS * 7).then(setDays), [api, t.sessions, t.day]);
  const goal = clamp01(t.focusedMs / (t.targetMinutes * 60_000));
  const byDay = new Map(days.map((d) => [d.day, d]));
  const end = new Date(`${t.day}T12:00:00`);
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const d = new Date(end);
    d.setDate(end.getDate() - (WEEKS * 7 - 1 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const row = byDay.get(key);
    return { key, v: row ? clamp01(row.focusedMs / (row.targetMinutes * 60_000)) : 0, ms: row?.focusedMs ?? 0 };
  });
  return (
    <Card label="Today" aside={<span className="caption">{t.streakDays > 0 ? `${t.streakDays}-day streak` : ''}</span>}>
      <div className="today__row">
        <span className="numeral today__num">{duration(t.focusedMs)}</span>
        <span className="dim">of {duration(t.targetMinutes * 60_000)}</span>
      </div>
      <Ticks value={goal} count={64} length={10} fill label="daily goal" />
      <div className="grid" role="img" aria-label={`Last ${WEEKS} weeks of focus`}>
        {cells.map((c) => (
          <span key={c.key} className="grid__cell" title={`${c.key}: ${duration(c.ms)}`} style={{ opacity: c.ms > 0 ? 0.12 + c.v * 0.6 : 0.05 }} />
        ))}
      </div>
    </Card>
  );
}
