// Session controls + what foci thinks you're doing, with one-tap correction.
import { useState } from 'react';
import type { Commands, FociState, Observed } from '../bridge';
import { clock } from '../design/format';
import { blockProgress, blockRemaining } from '../state/useFoci';
import { Ticks } from '../components/Ticks';
import { Card } from './Card';

const LABEL: Record<Observed, string> = { onTask: 'on task', neutral: 'neutral', offTask: 'off task', away: 'away', break: 'break', unknown: 'new' };

export function Now({ s, api, now }: { s: FociState; api: Commands; now: number }) {
  const [intent, setIntent] = useState('');
  const [minutes, setMinutes] = useState(50);
  const session = s.session;
  const left = blockRemaining(s, now) ?? 0;
  const a = s.activity;
  const start = () => void api.startSession(intent.trim() || s.suggestedIntent || 'Focus', minutes, null);

  return (
    <Card label={session ? (session.block.kind === 'break' ? 'Break' : 'Focusing on') : 'Start a session'}>
      {session ? (
        <>
          <div className="title now__intent">{session.intent}</div>
          <div className="now__timer">
            <span className="numeral">{clock(Math.abs(left))}</span>
            <span className="caption">{left < 0 ? 'overtime' : session.block.kind === 'break' ? 'of break left' : 'left in block'}</span>
          </div>
          <Ticks value={blockProgress(s, now)} count={64} length={10} fill label="block progress" />
          <div className="row">
            {session.block.kind === 'break'
              ? <button className="chip" data-primary onClick={() => void api.resumeWork(null)}>Back to work</button>
              : <button className="chip" data-primary={session.breakOffered || undefined} onClick={() => void api.startBreak(null)}>Take a break</button>}
            <button className="chip" onClick={() => void api.endSession()}>End session</button>
            <span className="dim mono now__blocks">{session.blocksDone} done</span>
          </div>
        </>
      ) : (
        <>
          <input
            className="field"
            aria-label="What are you focusing on?"
            placeholder={s.suggestedIntent ? `Again: ${s.suggestedIntent}` : 'What are you focusing on?'}
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && start()}
          />
          <div className="row">
            {[25, 50, 90].map((m) => (
              <button key={m} className="chip" aria-pressed={minutes === m} data-on={minutes === m || undefined} onClick={() => setMinutes(m)}>{m} min</button>
            ))}
            <button className="chip" data-primary style={{ marginLeft: 'auto' }} onClick={start}>Start</button>
          </div>
        </>
      )}
      <div className="now__activity">
        <span className={`now__dot now__dot--${a?.label ?? 'unknown'}`} />
        <span className="now__app" title={a?.title}>
          {a ? (a.domain ?? a.app.replace(/\.exe$/i, '')) : 'nothing yet'}
          {a?.title ? <span className="dim"> · {a.title}</span> : null}
        </span>
        <span className="caption">{a ? (a.label === 'unknown' && s.aiReady ? 'judging…' : LABEL[a.label]) : ''}</span>
      </div>
      {a && (
        <div className="row now__correct">
          <span className="dim">Wrong?</span>
          <button className="chip" disabled={a.label === 'onTask'} onClick={() => void api.correctActivity('onTask')}>It's work</button>
          <button className="chip" disabled={a.label === 'offTask'} onClick={() => void api.correctActivity('offTask')}>Not work</button>
          <button className="chip" disabled={a.label === 'neutral'} onClick={() => void api.correctActivity('neutral')}>Neutral</button>
        </div>
      )}
    </Card>
  );
}
