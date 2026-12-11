import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { driftOf, getBridge, type GlowState } from '../bridge';
import { Glow } from '../components/Glow';
import { retry } from '../state/retry';
import { useReducedMotion } from '../design/useReducedMotion';
import '../design/base.css';

function GlowWindow() {
  const [state, setState] = useState<GlowState>({ d: 0, phase: 'idle' });
  const [darkInk, setDarkInk] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      const o1 = await b.on.glow(setState);
      const o2 = await b.on.ink(setDarkInk);
      off = () => (o1(), o2());
      setState(await retry(() => b.api.getGlowState()));
      setDarkInk(await retry(() => b.api.getInk()));
    });
    return () => off?.();
  }, []);
  return <Glow d={driftOf(state)} resting={state.phase === 'break'} reducedMotion={reduced} darkInk={darkInk} />;
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlowWindow />
  </StrictMode>,
);
