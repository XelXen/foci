// The tank on screen. The canvas loop runs only while `active` (panel visible,
// Deep in view); reduced motion shows a still frame.
import { useEffect, useMemo, useRef } from 'react';
import type { DeepView } from '../bridge';
import { useReducedMotion } from '../design/useReducedMotion';
import { Tank as Sim, type SpeciesLook } from './sim';

export function Tank({ deep, murk, active, height, onPick, spotlight }: {
  deep: DeepView;
  murk: number;
  active: boolean;
  height: number;
  onPick: (id: number | null) => void;
  spotlight?: number | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim | null>(null);
  const still = useReducedMotion();
  const species = useMemo(() => Object.fromEntries(deep.species.map((s) => [s.id, { kind: s.kind, colors: s.colors } satisfies SpeciesLook])), [deep.species]);
  const decor = useMemo(() => deep.decor.filter((d) => d.placed).map((d) => d.id), [deep.decor]);

  useEffect(() => {
    if (!cv.current || !box.current) return;
    const s = new Sim(cv.current);
    sim.current = s;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      s.resize(e.contentRect.width, e.contentRect.height);
      s.still();
    });
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      s.stop();
      sim.current = null;
    };
  }, []);

  useEffect(() => {
    sim.current?.setWorld({ zone: deep.zone, creatures: deep.tank, species, decor, murk });
    if (still || !active) sim.current?.still();
  }, [deep.zone, deep.tank, species, decor, murk, still, active]);

  useEffect(() => {
    const s = sim.current;
    if (!s) return;
    if (active && !still) s.start();
    else s.stop();
    return () => s.stop();
  }, [active, still]);

  useEffect(() => {
    if (spotlight != null) sim.current?.spotlight(spotlight);
  }, [spotlight]);

  const tap = (e: React.PointerEvent) => {
    const s = sim.current;
    const r = box.current?.getBoundingClientRect();
    if (!s || !r) return;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const id = s.pick(x, y);
    s.selected = id;
    if (id === null) s.feed(x, y);
    if (still) s.still();
    onPick(id);
  };

  return (
    <div ref={box} className="tank" style={{ height }} onPointerDown={tap} role="img" aria-label={`Your tank: ${deep.tank.length} creatures`}>
      <canvas ref={cv} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
