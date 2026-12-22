// The panel: a header with your level, streak and pearls, four tabs, and sheets the
// person opens. What is on screen updates in place; only their own taps move things.
import { AnimatePresence, motion } from 'motion/react';
import { ChartColumn, Flame, Gem, House, ListChecks, Pin, PinOff, Settings as Gear, Shell, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Commands, CreatureView, DiveView, FociState, SpeciesView, TaskView } from '../bridge';
import { useDeep } from '../deep/useDeep';
import { plural } from '../design/format';
import { spring } from '../design/tokens';
import { CreatureCard } from '../screens/CreatureCard';
import { Deep } from '../screens/Deep';
import { Home } from '../screens/Home';
import { Plan } from '../screens/Plan';
import { LoggedDive, Reflect } from '../screens/Reflect';
import { Reveal } from '../screens/Reveal';
import { play } from '../screens/sound';
import { Stats } from '../screens/Stats';
import { Onboarding } from '../widgets/Onboarding';
import { Settings } from '../widgets/Settings';
import { Lockup } from './Brand';
import { TabBar, type Tab } from './TabBar';
import { Button, Num, Ring, Sheet } from './ui';
import '../design/system.css';
import '../screens/screens.css';

type TabId = 'home' | 'deep' | 'plan' | 'stats';
const ORDER: TabId[] = ['home', 'deep', 'plan', 'stats'];

export function Panel({ s, api, now, visible, onboarded }: { s: FociState; api: Commands; now: number; visible: boolean; onboarded: boolean }) {
  const [view, setView] = useState<'main' | 'settings' | 'welcome'>(onboarded ? 'main' : 'welcome');
  const [tab, setTab] = useState<TabId>('home');
  const [dir, setDir] = useState(0);
  const { deep, setDeep, refresh } = useDeep(api, s, visible);
  const [tasks, setTasks] = useState<TaskView[]>([]);
  const [revealing, setRevealing] = useState(false);
  const [spot, setSpot] = useState<number | null>(null);
  const [card, setCard] = useState<{ species: SpeciesView; creature?: CreatureView } | null>(null);
  const [dive, setDive] = useState<DiveView | null>(null);
  const [seaHost, setSeaHost] = useState<HTMLDivElement | null>(null);
  const inSession = !!s.session;
  useEffect(() => void api.tasks().then(setTasks).catch(() => undefined), [api, inSession, s.session?.blocksDone, view]);
  // Settings can delete everything, so read again on the way back.
  useEffect(() => void (view === 'main' && refresh()), [view, refresh]);
  // The sound belongs to a session: it ends with it.
  useEffect(() => {
    if (!inSession) play('off');
  }, [inSession]);

  const go = (t: TabId) => {
    setDir(ORDER.indexOf(t) - ORDER.indexOf(tab));
    setTab(t);
  };
  const released = () => {
    const id = deep?.unseen?.creature.id ?? null;
    setRevealing(false);
    void api.ackHatch().then(refresh);
    go('deep');
    setSpot(id);
  };
  const startTask = (t: TaskView) => void api.startSession(t.title, null, t.id).then(() => go('home'));
  const rate = (d: DiveView, mood: number) => void api.setMood(d.id, mood).then(() => setDive({ ...d, mood }));
  const species = (id: string) => deep?.species.find((x) => x.id === id);
  const pinned = s.pinned;
  const claimable = !!deep?.quests.some((q) => q.progress >= q.target && !deep.claimed.includes(q.slot));
  // Something to collect at home; not while you are there, and never during a block.
  const news = tab !== 'home' && s.session?.block.kind !== 'work' && (!!deep?.unseen || claimable);
  const tabs: Tab<TabId>[] = [
    { id: 'home', label: 'Home', icon: House, dot: news },
    { id: 'deep', label: 'Deep', icon: Shell },
    { id: 'plan', label: 'Plan', icon: ListChecks },
    { id: 'stats', label: 'Stats', icon: ChartColumn },
  ];
  // A finished session shows its dive the next time the panel is open.
  const recap = view === 'main' && !revealing ? s.recap : null;
  const live = visible && view === 'main' && !revealing && !recap;

  return (
    <motion.main className="panel2 glass" initial={{ x: 40, opacity: 0 }} animate={visible ? { x: 0, opacity: 1 } : { x: 40, opacity: 0 }} transition={{ type: 'spring', ...spring.panel }}
      data-sea={view === 'welcome' || undefined}>
      {view === 'welcome' && <div ref={setSeaHost} className="panel2__sea" />}
      <header className="phead">
        <Lockup className="phead__mark" />
        {deep && view === 'main' && (
          <div className="phead__stats">
            <span className="chip2" title={`Level ${deep.level}: ${Math.round(deep.xpInto)} of ${deep.xpNeed} XP`}>
              <Ring value={deep.xpInto / Math.max(1, deep.xpNeed)} size={16} stroke={2.5} glow={false} />
              <span className="t-num">Lv {deep.level}</span>
            </span>
            <span className="chip2" title={`${deep.streak}-day streak${deep.shields ? `, ${plural(deep.shields, 'shield')} for a missed day` : ''}`}>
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
                onClick={() => void api.setPinned(!pinned)} />
              <Button size="sm" variant="ghost" icon={<Gear size={15} />} label="Settings" pressed={view === 'settings'} onClick={() => setView(view === 'main' ? 'settings' : 'main')} />
            </>
          )}
          <Button size="sm" variant="ghost" icon={<X size={16} />} label="Close" onClick={() => void api.hideSurface('panel')} />
        </div>
      </header>

      <div className="pbody">
        {view === 'welcome' ? (
          <div className="screen screen--welcome"><Onboarding api={api} onDone={() => setView('main')} visible={visible} seaHost={seaHost} now={now} /></div>
        ) : view === 'settings' ? (
          <div className="screen"><Settings api={api} onClose={() => setView('main')} onTour={() => setView('welcome')} /></div>
        ) : !deep ? null : (
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div key={tab} className="screen" custom={dir}
              variants={{ enter: (d: number) => ({ x: d >= 0 ? 36 : -36, opacity: 0 }), center: { x: 0, opacity: 1 }, exit: (d: number) => ({ x: d >= 0 ? -36 : 36, opacity: 0 }) }}
              initial="enter" animate="center" exit="exit" transition={{ type: 'spring', ...spring.sheet }}>
              {tab === 'home' && <Home s={s} api={api} deep={deep} now={now} live={live} tasks={tasks} onEnd={() => void api.endSession()} onHatch={() => setRevealing(true)} onDeep={setDeep} />}
              {tab === 'deep' && (
                <Deep deep={deep} s={s} api={api} live={live} spotlight={spot} onDeep={setDeep}
                  onCreature={(c) => { const sp = species(c.species); if (sp) setCard({ species: sp, creature: c }); }}
                  onSpecies={(sp) => setCard({ species: sp })} />
              )}
              {tab === 'plan' && <Plan s={s} api={api} now={now} tasks={tasks} setTasks={setTasks} onStart={startTask} />}
              {tab === 'stats' && <Stats api={api} visible={visible} open={dive} onOpen={setDive} />}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
      {view === 'main' && <TabBar tabs={tabs} value={tab} onChange={go} />}

      <Sheet open={!!card} onClose={() => setCard(null)} label="Creature">
        {card && <CreatureCard species={card.species} creature={card.creature} family={deep?.families.find((f) => f.id === card.creature?.family)} />}
      </Sheet>
      <Sheet open={!!dive} onClose={() => setDive(null)} label="A dive">
        {dive && <LoggedDive dive={dive} onRate={(m) => rate(dive, m)} />}
      </Sheet>
      <Sheet open={!!recap} onClose={() => void api.dismissRecap()} label="Session complete">
        {recap && <Reflect recap={recap} api={api} onClose={() => void api.dismissRecap()} />}
      </Sheet>
      <AnimatePresence>
        {revealing && deep?.unseen && <Reveal hatch={deep.unseen} species={species(deep.unseen.creature.species)} deep={deep} onDone={released} />}
      </AnimatePresence>
    </motion.main>
  );
}
