import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getBridge } from '../bridge';
import { retry } from '../state/retry';
import { Panel } from '../components/Panel';
import { useBridge, useFociState, useNow, useSurface } from '../state/useFoci';
import '../design/base.css';
import '../design/glass.css';

function PanelWindow() {
  const b = useBridge();
  const s = useFociState();
  const now = useNow();
  const surf = useSurface('panel', !('__TAURI_INTERNALS__' in window));
  const [onboarded, setOnboarded] = useState<boolean>();
  useEffect(() => void (b && retry(() => b.api.getSettings()).then((x) => setOnboarded(x.onboarded))), [b]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && void getBridge().then((x) => x.api.hideSurface('panel'));
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  if (!b || !s || onboarded === undefined) return null;
  return <Panel s={s} api={b.api} now={now} visible={surf.visible} onboarded={onboarded} />;
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PanelWindow />
  </StrictMode>,
);
