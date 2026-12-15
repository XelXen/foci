// The tour's backdrop: the real Deep filling the whole panel, one zone deeper at
// every step, with the real glow on the panel's right edge. The canvas loop runs
// only while the panel is on screen (ADR 0006 exception for the tank).
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CreatureView, SpeciesView } from '../../bridge';
import { Glow } from '../../components/Glow';
import { Tank as Sim, type SpeciesLook } from '../../deep/sim';
import { useReducedMotion } from '../../design/useReducedMotion';

export interface SeaState {
  zone: number;
  /** Drift shown by the glow and the murk; null hides the glow. */
  d: number | null;
  resting: boolean;
  creatures: CreatureView[];
  spotlight: number | null;
}

function Water({ s, species, active }: { s: SeaState; species: SpeciesView[]; active: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim | null>(null);
  const still = useReducedMotion();
  const looks = useMemo(() => Object.fromEntries(species.map((x) => [x.id, { kind: x.kind, colors: x.colors } satisfies SpeciesLook])), [species]);

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const sm = new Sim(c);
    sim.current = sm;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      sm.resize(e.contentRect.width, e.contentRect.height);
      sm.still();
    });
    ro.observe(c);
    return () => {
      ro.disconnect();
      sm.stop();
      sim.current = null;
    };
  }, []);

  useEffect(() => {
    sim.current?.setWorld({ zone: s.zone, creatures: s.creatures, species: looks, decor: [], murk: s.d ?? 0 });
    if (still || !active) sim.current?.still();
  }, [s.zone, s.creatures, s.d, looks, still, active]);

  useEffect(() => {
    const sm = sim.current;
    if (!sm) return;
    if (active && !still) sm.start();
    else sm.stop();
    return () => sm.stop();
  }, [active, still]);

  useEffect(() => {
    if (s.spotlight != null) sim.current?.spotlight(s.spotlight);
  }, [s.spotlight]);

  return <canvas ref={cv} className="sea__water" />;
}

/** Rendered into the panel's backdrop host, behind the header and the tour. */
export function Sea({ host, s, species, active, dir }: { host: HTMLElement | null; s: SeaState; species: SpeciesView[]; active: boolean; dir: number }) {
  const reduced = useReducedMotion();
  if (!host) return null;
  // Going on sinks you: the new water rises from below.
  const off = reduced ? 0 : 14 * (dir >= 0 ? 1 : -1);
  return createPortal(
    <div className="sea" aria-hidden>
      <AnimatePresence initial={false}>
        <motion.div key={s.zone} className="sea__layer"
          initial={{ opacity: 0, y: `${off}%` }} animate={{ opacity: 1, y: '0%' }} exit={{ opacity: 0, y: `${-off}%` }}
          transition={{ duration: reduced ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}>
          <Water s={s} species={species} active={active} />
        </motion.div>
      </AnimatePresence>
      <div className="sea__shade" />
      <motion.div className="sea__glow" animate={{ opacity: s.d === null ? 0 : 1 }} transition={{ duration: reduced ? 0 : 0.5 }}>
        <Glow d={s.d ?? 0} resting={s.resting} reducedMotion={reduced || !active} />
      </motion.div>
    </div>,
    host,
  );
}
