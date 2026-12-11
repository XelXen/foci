import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { driftOf, getBridge, type GlowState } from '../bridge';
import { Glow } from '../components/Glow';
import { useReducedMotion } from '../design/useReducedMotion';
import '../design/base.css';

function GlowWindow() {
  const [state, setState] = useState<GlowState>({ d: 0, phase: 'idle' });
  const reduced = useReducedMotion();
  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      setState(await b.api.getGlowState());
      off = await b.on.glow(setState);
    });
    return () => off?.();
  }, []);
  return <Glow d={driftOf(state)} resting={state.phase === 'break'} reducedMotion={reduced} />;
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlowWindow />
  </StrictMode>,
);
