import { useEffect, useState } from 'react';
import type { Commands, FociState, LedgerEntry } from '../bridge';
import { stateColor } from '../design/color';
import { duration, timeOfDay } from '../design/format';
import { Card } from './Card';

export function Ledger({ s, api }: { s: FociState; api: Commands }) {
  const [rows, setRows] = useState<LedgerEntry[]>([]);
  useEffect(() => void api.ledger(null).then(setRows), [api, s.today.sessions]);
  return (
    <Card label="Ledger">
      {rows.length === 0 ? (
        <p className="dim empty">Finished sessions land here.</p>
      ) : (
        <ul className="list">
          {rows.map((r) => (
            <li key={r.id} className="ledger__row">
              <span className="now__dot" style={{ background: stateColor(r.meanD) }} title={`mean drift ${r.meanD.toFixed(2)}`} />
              <span className="ledger__what">
                {r.intent}
                {r.summary && <span className="dim ledger__summary">{r.summary}</span>}
              </span>
              <span className="mono dim">{timeOfDay(r.startedAt)}</span>
              <span className="mono">{duration(r.focusedMs)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
