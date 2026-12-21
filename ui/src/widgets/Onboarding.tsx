// First run: a dive. The real Deep fills the panel and every step sinks one zone
// deeper; each step has something to try in the water above its text (tour/).
// "I've used it" skips to one quick-setup screen. Each step fills the panel at a
// fixed size and the footer never moves: a step changes only when the user
// clicks (PLAN.md §8: no layout changes on their own).
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Commands, SpeciesView, ZoneView } from '../bridge';
import mark from '../assets/mark.png';
import { Word } from '../components/Brand';
import { useReducedMotion } from '../design/useReducedMotion';
import { FirstSession, QuickSetup } from './tour/setup';
import { hatchling, zoneCreatures } from './tour/demo';
import { DecideScene, DriftScene, HatchScene, PrivacyScene, ReachScene, TeachScene, type SetSea } from './tour/scenes';
import { Sea, type SeaState } from './tour/Sea';
import { STOPS, TOUR } from './tour/stops';
import './tour/tour.css';

export { TOUR };

type Path = 'ask' | 'tour' | 'setup' | 'start';

export function Onboarding({ api, onDone, visible = true, seaHost = null, now = 0 }: {
  api: Commands; onDone: () => void; visible?: boolean; seaHost?: HTMLElement | null; now?: number;
}) {
  const [path, setPath] = useState<Path>('ask');
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [species, setSpecies] = useState<SpeciesView[]>([]);
  const [zones, setZones] = useState<ZoneView[]>([]);
  const [glow, setGlow] = useState<{ d: number | null; resting: boolean }>({ d: 0, resting: false });
  const [hatched, setHatched] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => void api.getDeep().then((d) => (setSpecies(d.species), setZones(d.zones))).catch(() => undefined), [api]);

  const stop = path === 'tour' ? TOUR[i]! : null;
  const zone = stop ? STOPS[stop].zone : 0;
  const baby = useMemo(() => hatchling(species, STOPS.deep.zone), [species]);
  const creatures = useMemo(() => {
    const swim = zoneCreatures(species, zone, path === 'ask' ? 7 : 6);
    return stop === 'deep' && hatched && baby ? [...swim, baby] : swim;
  }, [species, zone, path, stop, hatched, baby]);
  const sea: SeaState = { zone, d: glow.d, resting: glow.resting, creatures, spotlight: stop === 'deep' && hatched && baby ? baby.id : null };
  const setSea: SetSea = useCallback((p) => setGlow((g) => ({ d: p.d === undefined ? g.d : p.d, resting: p.resting ?? g.resting })), []);

  const finish = () => void api.getSettings().then((s) => api.saveSettings({ ...s, onboarded: true })).then(onDone);
  const go = (p: Path, step = 0, d = 1) => {
    setDir(d);
    setPath(p);
    setI(step);
    // The glow stays lit wherever it is the subject; scenes set its drift.
    setGlow({ d: p === 'setup' || (p === 'tour' && (TOUR[step] === 'deep' || TOUR[step] === 'privacy')) ? null : 0, resting: false });
    if (p !== 'tour' || TOUR[step] !== 'deep') setHatched(false);
  };
  const key = path === 'tour' ? `tour-${i}` : path;
  const slide = reduced ? {} : { x: 18 * dir };
  const z = zones[zone];
  const fade = { initial: { opacity: 0, ...slide }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, ...(reduced ? {} : { x: -18 * dir }) },
    transition: { duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] as const } };

  return (
    <section className="welcome tour" data-path={path} aria-label="Welcome to foci">
      <Sea host={seaHost} s={sea} species={species} active={visible} dir={dir} />
      <div className="tour__stage">
        {z && path !== 'setup' && (
          <p className="tour__depth t-micro" aria-label={`Depth: ${z.name}, ${z.depth} metres`}>
            <span className="tour__depthline" />{z.depth ? `${z.depth.toLocaleString()} m` : 'Surface'} · {z.name}
          </p>
        )}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={key} className="tour__scene" {...fade}>
            {path === 'ask' && <Hello />}
            {stop === 'glow' && <DriftScene sea={setSea} />}
            {stop === 'decide' && <DecideScene sea={setSea} />}
            {stop === 'reach' && <ReachScene sea={setSea} now={now} />}
            {stop === 'teach' && <TeachScene sea={setSea} />}
            {stop === 'deep' && <HatchScene species={species} baby={baby} live={visible} onHatch={() => setHatched(true)} />}
            {stop === 'privacy' && <PrivacyScene />}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="tour__sheet">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={key} className="welcome__body" {...fade}>
            {path === 'ask' && <Ask onNew={() => go('tour')} onPro={() => go('setup')} />}
            {stop && (
              <>
                <h2 className="welcome__title">{STOPS[stop].title}</h2>
                <div className="welcome__text">{STOPS[stop].body}</div>
              </>
            )}
            {path === 'setup' && <QuickSetup api={api} />}
            {path === 'start' && <FirstSession api={api} onStarted={finish} />}
          </motion.div>
        </AnimatePresence>

        <footer className="welcome__foot">
          {path === 'ask' && <button className="btn btn--sm btn--ghost" onClick={finish}>Skip</button>}
          {path === 'tour' && (
            <>
              <button className="btn btn--sm btn--ghost" onClick={() => (i === 0 ? go('ask', 0, -1) : go('tour', i - 1, -1))}>Back</button>
              <Dots n={TOUR.length} at={i} />
              <button className="btn btn--sm btn--primary" onClick={() => (i < TOUR.length - 1 ? go('tour', i + 1) : go('start'))}>
                {i < TOUR.length - 1 ? 'Next' : 'Got it'}
              </button>
            </>
          )}
          {path === 'setup' && (
            <>
              <button className="btn btn--sm btn--ghost" onClick={() => go('tour')}>Show me the tour</button>
              <button className="btn btn--sm btn--primary" onClick={finish}>Done</button>
            </>
          )}
          {path === 'start' && (
            <>
              <button className="btn btn--sm btn--ghost" onClick={() => go('tour', TOUR.length - 1, -1)}>Back</button>
              <button className="btn btn--sm" onClick={finish}>Not now</button>
            </>
          )}
        </footer>
      </div>
    </section>
  );
}

function Dots({ n, at }: { n: number; at: number }) {
  return (
    <span className="welcome__dots" role="progressbar" aria-label="Tour progress" aria-valuemin={1} aria-valuemax={n} aria-valuenow={at + 1}>
      {Array.from({ length: n }, (_, k) => <i key={k} data-on={k === at || undefined} data-past={k < at || undefined} />)}
    </span>
  );
}

function Hello() {
  return (
    <div className="tour__hello">
      <img src={mark} alt="" width={56} height={56} />
      <h1 className="tour__big">Welcome to <Word /></h1>
      <p className="tour__lead">A quiet light at the edge of your screen, and an ocean that fills with life while you focus.</p>
    </div>
  );
}

function Ask({ onNew, onPro }: { onNew: () => void; onPro: () => void }) {
  return (
    <>
      <p className="t-micro welcome__q">Have you used foci before?</p>
      <div className="welcome__choices">
        <button className="welcome__choice" onClick={onNew}>
          <span className="title">I'm new</span>
          <span className="ink-3 t-sub">Take the dive: a minute, hands on</span>
        </button>
        <button className="welcome__choice" onClick={onPro}>
          <span className="title">I've used it</span>
          <span className="ink-3 t-sub">Quick setup, then get going</span>
        </button>
      </div>
    </>
  );
}
