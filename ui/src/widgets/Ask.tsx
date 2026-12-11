// Ask: one line to tell foci what to do. Quick commands work offline; with AI on,
// free-form questions go to the assistant. The reply line has a fixed height so
// nothing below it moves (PLAN.md §8).
import { useState } from 'react';
import type { AskResult, Commands } from '../bridge';

export function Ask({ api, onActed }: { api: Commands; onActed: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskResult | null>(null);
  const send = () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    void api
      .ask(text)
      .then((r) => {
        setRes(r);
        if (r.done.length) setText('');
        if (r.done.length) onActed();
      })
      .catch(() => setRes({ reply: 'Something went wrong. Try again.', done: [], source: 'help' }))
      .finally(() => setBusy(false));
  };
  const line = res ? [res.done.join(' · '), res.done.length ? '' : res.reply].filter(Boolean).join('') : '';
  return (
    <section className="ask" aria-label="Ask foci">
      <input
        className="field"
        aria-label="Ask foci"
        placeholder="Tell foci… “start 25 min on the report”"
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && send()}
      />
      <p className="ask__reply caption" role="status" aria-live="polite" title={res?.reply}>
        {busy ? 'Thinking…' : line}
      </p>
    </section>
  );
}
