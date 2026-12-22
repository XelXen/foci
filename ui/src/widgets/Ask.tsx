// Ask: one line to tell foci what to do. Quick commands work offline; with AI on,
// free-form questions go to the assistant. Two lines are always kept for the reply, so
// nothing below moves when it comes; a tap opens a longer one.
import { useState } from 'react';
import type { AskResult, Commands } from '../bridge';

const TWO_LINES = 122;

export function Ask({ api, onActed }: { api: Commands; onActed: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskResult | null>(null);
  const [open, setOpen] = useState(false);
  const send = () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setOpen(false);
    void api
      .ask(text)
      .then((r) => {
        setRes(r);
        if (r.done.length) {
          setText('');
          onActed();
        }
      })
      .catch(() => setRes({ reply: 'Something went wrong. Try again.', done: [], source: 'help' }))
      .finally(() => setBusy(false));
  };
  const line = busy ? 'Thinking…' : !res ? 'Or “break 10 min”, “park: call Sam”, “remind me at 5 pm”' : res.done.length ? res.done.join(' · ') : res.reply;
  return (
    <section className="ask" aria-label="Ask foci">
      <input
        className="input"
        aria-label="Ask foci"
        placeholder="Tell foci… “start 25 min on the report”"
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && send()}
      />
      <div className="ask__reply" role="status" aria-live="polite">
        {line.length > TWO_LINES ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{line}</button> : line}
      </div>
    </section>
  );
}
