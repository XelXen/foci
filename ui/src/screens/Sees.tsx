// What foci sees: the window in front, how it counts for this goal, and why. One tap
// puts it right. The card keeps its size whatever it has to say.
import { useState } from 'react';
import type { ActivityView, Commands, FociState, Observed } from '../bridge';
import { Button } from '../components/ui';
import { minutesLeft } from '../design/format';

/** Whether time here is lost to the goal, now or in a few minutes. */
const against = (a: ActivityView) => a.class === 'offTask' || a.label === 'offTask' || a.label === 'beside';

/** What people can say about a place. foci had a third answer until 0.2, and it still holds. */
export const answer = (label: Observed) => (label === 'onTask' ? 'Work' : label === 'neutral' ? 'Neutral' : 'Not work');

export function reason(a: ActivityView): string {
  switch (a.why.type) {
    case 'youSaid': return `You said it's ${answer(a.label).toLowerCase()}${a.why.always ? '' : ' for goals like this'}`;
    case 'fits': return 'Fits your goal';
    case 'named': return 'Your goal names it';
    case 'about': return `About “${a.why.word}”, like your goal`;
    case 'lesson': return 'A lesson, so it counts';
    case 'helps': return 'Helps with any goal';
    case 'tool': return 'A work tool';
    case 'beside': return a.freeMs ? `Not this goal, fine for ${minutesLeft(a.freeMs)} more min` : 'Not this goal, and its free minutes are used up';
    case 'lure': return 'Pulls away from your goal';
    case 'calm': return 'The glow waits here';
    case 'call': return 'On a call, so the glow waits';
    case 'new': return a.checking ? 'Checking…' : 'New to foci, so it counts';
    case 'judged': return against(a) ? "The AI says it doesn't fit" : 'The AI says it fits your goal';
    case 'locked': return 'Locked';
  }
}

interface Said { place: string; key: string | null; goal: string | null; label: Observed }

function Card({ dot, title, sub, tip, children }: { dot: string; title: string; sub: string; tip?: string; children?: React.ReactNode }) {
  return (
    <section className="surface sees" aria-label="What foci sees">
      <span className="dot" data-c={dot} />
      <div className="grow">
        <div className="t-body ellipsis" title={tip}>{title}</div>
        <div className="t-label ellipsis" title={sub}>{sub}</div>
      </div>
      {children}
    </section>
  );
}

export function Sees({ s, api, live }: { s: FociState; api: Commands; live: boolean }) {
  const [said, setSaid] = useState<Said | null>(null);
  const a = s.activity;
  const away = s.session?.wasAwayMs ?? null;
  // Next time the panel opens, the card is about the window again.
  if (said && (!live || a?.place !== said.place)) setSaid(null);

  if (away !== null) {
    return (
      <Card dot="away" title={`You were away ${Math.max(1, Math.round(away / 60_000))} min`} sub="Was that work?">
        <Button size="sm" variant="primary" onClick={() => void api.answerAway(true)}>It was</Button>
        <Button size="sm" onClick={() => void api.answerAway(false)}>No</Button>
      </Card>
    );
  }
  if (!a) return <Card dot="none" title="Nothing yet" sub="foci looks at the window you work in" />;

  if (said) {
    const how = said.key === null ? 'for this session' : said.goal === null ? 'for every goal' : 'for goals like this';
    const always = () => said.key && void api.setCorrection(said.key, null, said.label).then(() => setSaid({ ...said, goal: null }));
    const undo = () => said.key && void api.removeCorrection(said.key, said.goal).then(() => setSaid(null));
    return (
      <Card dot={said.label} title={a.place} sub={`Got it. ${answer(said.label)} ${how}`} tip={a.title}>
        {said.key !== null && said.goal !== null && <Button size="sm" onClick={always}>Always</Button>}
        {said.key !== null && <Button size="sm" variant="ghost" onClick={undo}>Undo</Button>}
      </Card>
    );
  }
  const tell = (label: Observed) => void api.correctActivity(label).then((c) => setSaid({ place: a.place, key: c?.place ?? null, goal: c?.goal ?? null, label }));
  // Where the glow waits it is neither, so both answers are open.
  const [open, waits] = [a.why.type !== 'locked', a.label === 'neutral'];
  return (
    <Card dot={a.class} title={a.kind ? `${a.place} · ${a.kind}` : a.place} sub={reason(a)} tip={a.title}>
      {open && (waits || against(a)) && <Button size="sm" onClick={() => tell('onTask')}>It's work</Button>}
      {open && !against(a) && <Button size="sm" variant="ghost" onClick={() => tell('offTask')}>Not work</Button>}
    </Card>
  );
}
