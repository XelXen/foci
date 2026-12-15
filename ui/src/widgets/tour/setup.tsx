// The end of the first run: quick setup for people who know foci, and an
// optional first session for people who took the tour.
import { useEffect, useState } from 'react';
import type { Commands, Settings } from '../../bridge';
import { NumberSetting } from '../Settings';

export function QuickSetup({ api }: { api: Commands }) {
  const [s, setS] = useState<Settings>();
  useEffect(() => void api.getSettings().then(setS), [api]);
  if (!s) return null;
  const save = (next: Settings) => (setS(next), void api.saveSettings(next));
  const num = (label: string, k: 'dailyTargetMinutes' | 'workMinutes' | 'breakMinutes', min: number, max: number) => (
    <NumberSetting label={label} value={s[k]} min={min} max={max} set={(v) => save({ ...s, [k]: v })} />
  );
  const toggle = (label: string, hint: string, k: 'autostart' | 'edgeBandAnywhere') => (
    <label className="setting">
      <span>{label}<span className="dim setting__hint">{hint}</span></span>
      <input type="checkbox" role="switch" checked={s[k]} onChange={(e) => save({ ...s, [k]: e.target.checked })} />
    </label>
  );
  return (
    <>
      <h2 className="welcome__title">Welcome back</h2>
      <p className="welcome__lead">The basics. Everything else lives behind ⚙.</p>
      <div className="card welcome__setup">
        {num('Daily goal (minutes)', 'dailyTargetMinutes', 15, 720)}
        {num('Work block (minutes)', 'workMinutes', 5, 180)}
        {num('Break (minutes)', 'breakMinutes', 1, 60)}
        {toggle('Start with Windows', 'Open foci when you sign in', 'autostart')}
        {toggle('Reveal anywhere on the edge', 'Otherwise only near the glow', 'edgeBandAnywhere')}
      </div>
      <p className="dim small">Shortcut: <span className="mono">Ctrl+Alt+F</span> opens the panel.</p>
    </>
  );
}

export function FirstSession({ api, onStarted }: { api: Commands; onStarted: () => void }) {
  const [intent, setIntent] = useState('');
  const [minutes, setMinutes] = useState(25);
  const start = () => void api.startSession(intent.trim() || 'Focus', minutes, null).then(onStarted);
  return (
    <>
      <h2 className="welcome__title">Try a first session?</h2>
      <p className="welcome__lead">Name one thing to work on, then watch the edge while you work. Your first egg hatches when the block ends.</p>
      <input className="field" aria-label="What are you focusing on?" placeholder="What are you focusing on?" value={intent}
        onChange={(e) => setIntent(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} autoFocus />
      <div className="row">
        {[25, 50].map((m) => (
          <button key={m} className="chip" aria-pressed={minutes === m} data-on={minutes === m || undefined} onClick={() => setMinutes(m)}>{m} min</button>
        ))}
        <button className="btn btn--sm btn--primary" style={{ marginLeft: 'auto' }} onClick={start}>Start</button>
      </div>
    </>
  );
}
