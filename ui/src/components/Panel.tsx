// The panel: a fixed column of widgets. Order and sizes never change while it is
// open (PLAN.md §8): content updates in place, nothing jumps.
import { motion } from 'motion/react';
import { useState } from 'react';
import type { Commands, FociState } from '../bridge';
import mark from '../assets/mark.png';
import { spring } from '../design/tokens';
import { Alarms } from '../widgets/Alarms';
import { Ask } from '../widgets/Ask';
import { Ledger } from '../widgets/Ledger';
import { Now } from '../widgets/Now';
import { Onboarding } from '../widgets/Onboarding';
import { Parking } from '../widgets/Parking';
import { Settings } from '../widgets/Settings';
import { Today } from '../widgets/Today';
import { Tree } from '../widgets/Tree';
import './Panel.css';

export function Panel({ s, api, now, visible, onboarded }: { s: FociState; api: Commands; now: number; visible: boolean; onboarded: boolean }) {
  const [view, setView] = useState<'main' | 'settings' | 'welcome'>(onboarded ? 'main' : 'welcome');
  const [acted, setActed] = useState(0);
  const pinned = !!s.pinned;
  return (
    <motion.main
      className="panel glass"
      initial={{ x: 40, opacity: 0 }}
      animate={visible ? { x: 0, opacity: 1 } : { x: 40, opacity: 0 }}
      transition={{ type: 'spring', ...spring.panel }}
    >
      <header className="panel__head">
        <span className="panel__mark"><img src={mark} alt="" width={18} height={18} />foci</span>
        <div className="row">
          {view !== 'welcome' && <>
          <button className="chip" aria-pressed={pinned} data-on={pinned || undefined} onClick={() => void api.setPinned(pinned ? null : { kind: s.session ? 'timer' : 'goal' })}>
            {pinned ? 'Unpin' : 'Pin to edge'}
          </button>
          <button className="chip icon" aria-label="Settings" aria-pressed={view === 'settings'} onClick={() => setView(view === 'main' ? 'settings' : 'main')}>⚙</button>
          </>}
          <button className="chip icon" aria-label="Close" onClick={() => void api.hideSurface('panel')}>×</button>
        </div>
      </header>
      <div className="panel__scroll" data-view={view}>
        {view === 'welcome' ? (
          <Onboarding api={api} onDone={() => setView('main')} />
        ) : view === 'settings' ? (
          <Settings api={api} onClose={() => setView('main')} onTour={() => setView('welcome')} />
        ) : (
          <div className="stack">
            <Ask api={api} onActed={() => setActed((n) => n + 1)} />
            <Now s={s} api={api} now={now} />
            <Today s={s} api={api} />
            <Tree s={s} api={api} />
            <Ledger s={s} api={api} />
            <Alarms s={s} api={api} now={now} />
            <Parking key={acted} api={api} />
          </div>
        )}
      </div>
    </motion.main>
  );
}
