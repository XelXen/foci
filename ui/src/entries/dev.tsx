// Dev player: drives the real glow window (through the bridge) from a D slider
// or a scripted timeline. Phase 1 replaces the scripts with YAML scenarios run
// by the Rust engine.
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { driftOf, getBridge, isResting, type GlowState, type Phase } from '../bridge';
import { Glow } from '../components/Glow';
import { backdrops } from '../gallery/backdrops';
import '../design/base.css';

type Script = { name: string; steps: [atMs: number, d: number][] };

const scripts: Script[] = [
  { name: 'drift → recover', steps: [[0, 0], [2000, 0.3], [4000, 0.5], [6000, 0.7], [8000, 0.9], [10000, 1], [12000, 0.5], [13000, 0.25], [14000, 0.1], [15000, 0]] },
  { name: 'quick glance', steps: [[0, 0], [10000, 0]] },
  { name: 'slow amber', steps: [[0, 0.1], [3000, 0.35], [6000, 0.5], [9000, 0.6]] },
];

function Dev() {
  const [state, setState] = useState<GlowState>({ d: 0, phase: 'focus' });
  const [kind, setKind] = useState('…');
  const timers = useRef<number[]>([]);

  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      setKind(b.kind);
      setState(await b.api.getGlowState());
      off = await b.on.glow(setState);
    });
    return () => off?.();
  }, []);

  const send = (d: number, phase: Phase = state.phase) => void getBridge().then((b) => b.api.setDrift(d, phase));
  const play = (s: Script) => {
    timers.current.forEach(clearTimeout);
    timers.current = s.steps.map(([at, d]) => window.setTimeout(() => send(d), at));
  };
  const d = driftOf(state);

  return (
    <main style={{ display: 'grid', gridTemplateColumns: '1fr 140px', height: '100%', background: '#0d0f12', color: '#cfd3d8' }}>
      <section style={{ padding: 24, display: 'grid', gap: 16, alignContent: 'start', fontSize: 13 }}>
        <h1 style={{ fontWeight: 300, fontSize: 28, margin: 0 }}>foci · dev <small style={{ opacity: 0.5, fontSize: 12 }}>bridge: {kind}</small></h1>
        <label>
          D = <span style={{ fontFamily: 'Geist Mono Variable' }}>{d.toFixed(2)}</span>
          <input aria-label="drift" type="range" min={0} max={1} step={0.01} value={d} onChange={(e) => send(Number(e.target.value))} style={{ width: '100%' }} />
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['idle', 'focus', 'break', 'away'] as Phase[]).map((p) => (
            <button key={p} onClick={() => send(d, p)} aria-pressed={state.phase === p}>{p}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {scripts.map((s) => <button key={s.name} onClick={() => play(s)}>{s.name}</button>)}
        </div>
      </section>
      <div style={{ position: 'relative', ...backdrops.dark }}>
        <Glow d={d} resting={isResting(state)} />
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Dev />
  </StrictMode>,
);
