// The panel (foci 2, ADR 0008): a header with your level, streak and pearls,
// four tabs (Home, Deep, Plan, Stats) and overlays the user opens themselves.
// Content updates in place; only the user's own taps change the layout.
import { AnimatePresence, motion } from 'motion/react';
import { ChartColumn, Flame, Gem, House, ListChecks, Pin, PinOff, Settings as Gear, Shell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Commands, CreatureView, FociState, SessionRecap, SpeciesView, TaskView } from '../bridge';
import mark from '../assets/mark.png';
import { useDeep } from '../deep/useDeep';
import { spring } from '../design/tokens';
import { CreatureCard } from '../screens/CreatureCard';
import { Deep } from '../screens/Deep';
import { Home } from '../screens/Home';
import { Plan } from '../screens/Plan';
import { Reflect } from '../screens/Reflect';
import { Reveal } from '../screens/Reveal';
import { play } from '../screens/sound';
import { Stats } from '../screens/Stats';
import { Onboarding } from '../widgets/Onboarding';
import { Settings } from '../widgets/Settings';
import { TabBar, type Tab } from './TabBar';
import { Button, Num, Ring, Sheet } from './ui';
import '../design/system.css';
import '../screens/screens.css';
import './Panel.css';

type TabId = 'home' | 'deep' | 'plan' | 'stats';
const ORDER: TabId[] = ['home', 'deep', 'plan', 'stats'];

export function Panel({ s, api, now, visible, onboarded }: { s: FociState; api: Commands; now: number; visible: boolean; onboarded: boolean }) {
  const [view, setView] = useState<'main' | 'settings' | 'welcome'>(onboarded ? 'main' : 'welcome');
  const [tab, setTab] = useState<TabId>('home');
  const [dir, setDir] = useState(0);
  const { deep, setDeep, refresh } = useDeep(api, s, visible);
  const [tasks, setTasks] = useState<TaskView[]>([]);
  const [recap, setRecap] = useState<SessionRecap | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [spot, setSpot] = useState<number | null>(null);
  const [card, setCard] = useState<{ species: SpeciesView; creature?: CreatureView } | null>(null);
  const [seaHost, setSeaHost] = useState<HTMLDivElement | null>(null);
  const inSession = !!s.session;
  useEffect(() => void api.tasks().then(setTasks).catch(() => undefined), [api, inSession, s.session?.blocksDone, view]);
  // Settings can delete everything, so read again on the way back.
  useEffect(() => void (view === 'main' && refresh()), [view, refresh]);
  // A soundscape belongs to a session: it ends with it.
  useEffect(() => {
    if (!inSession) play('off');
  }, [inSession]);

  const go = (t: TabId) => {
    setDir(ORDER.indexOf(t) - ORDER.indexOf(tab));
    setTab(t);
  };
  const end = () => void api.endSession().then((r) => r && setRecap(r));
  const released = () => {
    const id = deep?.unseen?.creature.id ?? null;
    setRevealing(false);
    void api.ackHatch().then(refresh);
    go('deep');
    setSpot(id);
  };
  const startTask = (t: TaskView) => void api.startSession(t.title, null, t.id).then(() => go('home'));
  const species = (id: string) => deep?.species.find((x) => x.id === id);
  const pinned = !!s.pinned;
  const claimable = !!deep?.quests.some((q) => q.progress >= q.target && !deep.claimed.includes(q.slot));
  const tabs: Tab<TabId>[] = [
    { id: 'home', label: 'Home', icon: House, dot: !!deep?.unseen || claimable },
    { id: 'deep', label: 'Deep', icon: Shell },
    { id: 'plan', label: 'Plan', icon: ListChecks },
    { id: 'stats', label: 'Stats', icon: ChartColumn },
  ];
  const live = visible && view === 'main' && !revealing;

  return (
    <motion.main className="panel2 glass" initial={{ x: 40, opacity: 0 }} animate={visible ? { x: 0, opacity: 1 } : { x: 40, opacity: 0 }} transition={{ type: 'spring', ...spring.panel }}
      data-sea={view === 'welcome' || undefined}>
      {view === 'welcome' && <div ref={setSeaHost} className="panel2__sea" />}
      <header className="phead">
        <span className="phead__mark"><img src={mark} alt="" width={18} height={18} />foci</span>
        {deep && view === 'main' && (
          <div className="phead__stats">
            <span className="chip2" title={`Level ${deep.level}: ${Math.round(deep.xpInto)} of ${deep.xpNeed} XP`}>
              <Ring value={deep.xpInto / Math.max(1, deep.xpNeed)} size={16} stroke={2.5} glow={false} />
              <span className="t-num">Lv {deep.level}</span>
            </span>
            <span className="chip2" title={`${deep.streak}-day streak${deep.shields ? `, ${deep.shields} shield${deep.shields > 1 ? 's' : ''}` : ''}`}>
              <Flame size={13} color={deep.streak ? 'var(--amber)' : 'var(--ink-3)'} fill={deep.streak ? 'var(--amber)' : 'none'} />
              <span className="t-num">{deep.streak}</span>
            </span>
            <span className="chip2" title="Pearls"><Gem size={13} color="var(--teal)" /><Num className="t-num" value={deep.pearls} /></span>
          </div>
        )}
        <div className="phead__btns" style={view !== 'main' || !deep ? { marginLeft: 'auto' } : undefined}>
          {view !== 'welcome' && (
            <>
              <Button size="sm" variant="ghost" icon={pinned ? <PinOff size={15} /> : <Pin size={15} />} label={pinned ? 'Unpin from edge' : 'Pin to edge'} pressed={pinned}
                onClick={() => void api.setPinned(pinned ? null : { kind: s.session ? 'timer' : 'goal' })} />
              <Button size="sm" variant="ghost" icon={<Gear size={15} />} label="Settings" pressed={view === 'settings'} onClick={() => setView(view === 'main' ? 'settings' : 'main')} />
            </>
          )}
          <Button size="sm" variant="ghost" icon={<X size={16} />} label="Close" onClick={() => void api.hideSurface('panel')} />
        </div>
      </header>

      <div className="pbody">
        {view !== 'main' ? (
          <div className="screen panel__scroll" data-view={view}>
            {view === 'welcome' ? <Onboarding api={api} onDone={() => setView('main')} visible={visible} seaHost={seaHost} now={now} /> : <Settings api={api} onClose={() => setView('main')} onTour={() => setView('welcome')} />}
          </div>
        ) : !deep ? null : (
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div key={tab} className="screen" custom={dir}
              variants={{ enter: (d: number) => ({ x: d >= 0 ? 36 : -36, opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (d: number) => ({ x: d >= 0 ? -36 : 36, opacity: 0 }) }}
              initial="enter" animate="center" exit="exit" transition={{ type: 'spring', ...spring.sheet }}>
              {tab === 'home' && <Home s={s} api={api} deep={deep} now={now} live={live} tasks={tasks} onEnd={end} onHatch={() => setRevealing(true)} onDeep={setDeep} />}
              {tab === 'deep' && deep && (
                <Deep deep={deep} s={s} api={api} live={live} spotlight={spot} onDeep={setDeep}
                  onCreature={(c) => { const sp = species(c.species); if (sp) setCard({ species: sp, creature: c }); }}
                  onSpecies={(sp) => setCard({ species: sp })} />
              )}
              {tab === 'plan' && <Plan s={s} api={api} now={now} tasks={tasks} setTasks={setTasks} onStart={startTask} />}
              {tab === 'stats' && <Stats api={api} />}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
      {view === 'main' && <TabBar tabs={tabs} value={tab} onChange={go} />}

      <Sheet open={!!card} onClose={() => setCard(null)} label="Creature">
        {card && <CreatureCard species={card.species} creature={card.creature} family={deep?.families.find((f) => f.id === card.creature?.family)} />}
      </Sheet>
      <Sheet open={!!recap} onClose={() => setRecap(null)} label="Session complete">
        {recap && <Reflect recap={recap} api={api} onClose={() => setRecap(null)} />}
      </Sheet>
      <AnimatePresence>
        {revealing && deep?.unseen && <Reveal hatch={deep.unseen} species={species(deep.unseen.creature.species)} deep={deep} onDone={released} />}
      </AnimatePresence>
    </motion.main>
  );
}
