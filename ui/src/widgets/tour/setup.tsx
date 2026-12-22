// The end of the first run: quick setup for people who know foci, and an
// optional first session for people who took the tour.
import { useEffect, useState } from 'react';
import type { Commands, Settings } from '../../bridge';
import { Button, Toggle } from '../../components/ui';
import { GoalLine, Length } from '../../screens/Start';
import { NumberSetting, Setting } from '../Settings';

export function QuickSetup({ api }: { api: Commands }) {
  const [s, setS] = useState<Settings>();
  useEffect(() => void api.getSettings().then(setS), [api]);
  if (!s) return null;
  const save = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    void api.saveSettings(next);
  };
  return (
    <>
      <h2 className="welcome__title">Welcome back</h2>
      <p className="welcome__lead">The basics. Everything else is in Settings.</p>
      <div className="surface sets">
        <NumberSetting label="Daily goal (minutes)" value={s.dailyTargetMinutes} min={15} max={720} set={(v) => save({ dailyTargetMinutes: v })} />
        <NumberSetting label="Focus block (minutes)" value={s.workMinutes} min={5} max={180} set={(v) => save({ workMinutes: v })} />
        <NumberSetting label="Break (minutes)" value={s.breakMinutes} min={1} max={60} set={(v) => save({ breakMinutes: v })} />
        <Setting label="Start with Windows"><Toggle label="Start with Windows" on={s.autostart} set={(v) => save({ autostart: v })} /></Setting>
        <Setting label="Reveal anywhere on the edge" hint="Otherwise only near the glow"><Toggle label="Reveal anywhere on the edge" on={s.edgeBandAnywhere} set={(v) => save({ edgeBandAnywhere: v })} /></Setting>
      </div>
      <p className="welcome__note"><kbd>Ctrl+Alt+F</kbd> opens this panel from anywhere.</p>
    </>
  );
}

export function FirstSession({ api, onStarted }: { api: Commands; onStarted: () => void }) {
  const [intent, setIntent] = useState('');
  const [minutes, setMinutes] = useState(25);
  const start = () => void api.startSession(intent.trim(), minutes, null).then(onStarted);
  return (
    <>
      <h2 className="welcome__title">Try a first dive?</h2>
      <p className="welcome__lead">Name one thing to work on, then watch the edge while you work. Your first egg hatches when the block ends.</p>
      <div>
        <input className="input" aria-label="What are you focusing on?" placeholder="What are you focusing on?" value={intent}
          onChange={(e) => setIntent(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} autoFocus />
        <GoalLine text={intent} api={api} />
      </div>
      <div className="tour__go">
        <Length value={minutes} onChange={setMinutes} />
        <Button variant="primary" onClick={start}>Start</Button>
      </div>
    </>
  );
}
