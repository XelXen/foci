// Parking lot: catch a stray thought without leaving the task.
import { useEffect, useState } from 'react';
import type { Commands, ThoughtView } from '../bridge';
import { Card } from './Card';

export function Parking({ api }: { api: Commands }) {
  const [items, setItems] = useState<ThoughtView[]>([]);
  const [text, setText] = useState('');
  useEffect(() => void api.listThoughts().then(setItems), [api]);
  const park = () => {
    if (!text.trim()) return;
    void api.parkThought(text).then((t) => (setItems(t), setText('')));
  };
  return (
    <Card label="Parking lot" aside={<span className="caption mono">{items.length || ''}</span>}>
      <input className="field" aria-label="Park a thought" placeholder="Park a thought for later…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && park()} />
      {items.length > 0 && (
        <ul className="list">
          {items.slice(0, 8).map((t) => (
            <li key={t.id} className="ledger__row">
              <span className="ledger__what">{t.text}</span>
              <button className="chip icon" aria-label={`Done: ${t.text}`} onClick={() => void api.deleteThought(t.id).then(setItems)}>✓</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
