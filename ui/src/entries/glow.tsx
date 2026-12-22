import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { driftOf, getBridge, isResting, type GlowState } from '../bridge';
import { Glow } from '../components/Glow';
import { retry } from '../state/retry';
import { useReducedMotion } from '../design/useReducedMotion';
import '../design/base.css';

function GlowWindow() {
  const [state, setState] = useState<GlowState>({ d: 0, phase: 'idle' });
  const [darkInk, setDarkInk] = useState(false);
  const [pill, setPill] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      const o1 = await b.on.glow(setState);
      const o2 = await b.on.ink(setDarkInk);
      const o3 = await b.on.surface((x) => x.surface === 'pill' && setPill(x.visible));
      off = () => (o1(), o2(), o3());
      setState(await retry(() => b.api.getGlowState()));
      setDarkInk(await retry(() => b.api.getInk()));
    });
    return () => off?.();
  }, []);
  return <Glow d={driftOf(state)} resting={isResting(state)} reducedMotion={reduced} darkInk={darkInk} pill={pill} />;
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlowWindow />
  </StrictMode>,
);
