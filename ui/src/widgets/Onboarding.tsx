import type { Commands } from '../bridge';
import { Card } from './Card';

export function Onboarding({ api, onDone }: { api: Commands; onDone: () => void }) {
  const finish = () => void api.getSettings().then((s) => api.saveSettings({ ...s, onboarded: true })).then(onDone);
  return (
    <Card label="Welcome to foci">
      <ol className="onboard">
        <li><b>The glow</b> on the right edge is your drift. Green is focused; it warms slowly as you wander and cools fast when you're back.</li>
        <li><b>Push the mouse</b> against the right edge near the glow to reveal the pill. Click it to open this panel. <span className="mono dim">Ctrl+Alt+F</span> works too.</li>
        <li><b>Nothing is blocked.</b> foci never closes, hides or nags. If it guesses wrong, tap "It's work" once and it learns.</li>
        <li><b>Private by default.</b> Activity stays on this PC. AI is off until you turn it on in settings.</li>
      </ol>
      <div className="row"><button className="chip" data-primary onClick={finish}>Got it</button></div>
    </Card>
  );
}
