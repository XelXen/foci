// Dev stage for the glow <-> pill morph: both "windows" laid out exactly as on
// screen (right-aligned, centred on the same point). Toggle with Space, or
// window.__pill(true|false) from tests. Not in production builds.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { baseState } from '../bridge/mock';
import { Glow } from '../components/Glow';
import { Pill } from '../components/Pill';
import { backdrops, type BackdropName } from '../gallery/backdrops';
import '../design/base.css';
import '../design/glass.css';

const q = new URLSearchParams(location.search);
const d = Number(q.get('d') ?? 0.7);
const NOW = Date.parse('2026-12-10T12:00:00Z');
const bg = (q.get('bg') ?? 'dark') as BackdropName;

function Stage() {
  const [pill, setPill] = useState(false);
  useEffect(() => {
    (window as unknown as { __pill: (v: boolean) => void }).__pill = setPill;
    const key = (e: KeyboardEvent) => e.key === ' ' && setPill((p) => !p);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const s = { ...baseState(), glow: { d, phase: 'focus' as const } };
  return (
    <div style={{ position: 'fixed', inset: 0, ...backdrops[bg] }}>
      <div style={{ position: 'absolute', right: 0, top: '50%', width: 140, height: 560, translate: '0 -50%' }}>
        <Glow d={d} pill={pill} />
      </div>
      <div style={{ position: 'absolute', right: 0, top: '50%', width: 140, height: 240, translate: '0 -50%' }}>
        <Pill s={s} now={NOW} visible={pill} near notice={undefined} onOpen={() => setPill(false)} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Stage />
  </StrictMode>,
);
