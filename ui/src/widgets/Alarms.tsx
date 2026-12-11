import { useState } from 'react';
import type { Commands, FociState } from '../bridge';
import { minutesLeft, timeOfDay } from '../design/format';
import { Card } from './Card';

export function Alarms({ s, api, now }: { s: FociState; api: Commands; now: number }) {
  const [label, setLabel] = useState('');
  const [mins, setMins] = useState('15');
  const add = () => {
    const m = Number(mins);
    if (!Number.isFinite(m) || m <= 0) return;
    void api.addAlarm(label.trim() || `Alarm (${m} min)`, null, m).then(() => setLabel(''));
  };
  return (
    <Card label="Alarms">
      <div className="row">
        <input className="field" aria-label="Alarm label" placeholder="Remind me to…" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input className="field alarms__mins mono" aria-label="Minutes from now" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/[^\d.]/g, ''))} />
        <button className="chip" onClick={add}>Add</button>
      </div>
      {s.alarms.length > 0 && (
        <ul className="list">
          {s.alarms.map((a) => (
            <li key={a.id} className="ledger__row">
              <span className="ledger__what">{a.label}</span>
              <span className="mono dim">{timeOfDay(a.at)}</span>
              <span className="mono">{minutesLeft(a.at - now)}m</span>
              <button className="chip icon" aria-label={`Delete ${a.label}`} onClick={() => void api.deleteAlarm(a.id)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
