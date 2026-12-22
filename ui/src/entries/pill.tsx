import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { getBridge } from '../bridge';
import { Pill } from '../components/Pill';
import { useBridge, useFociState, useNotice, useNow, useSurface } from '../state/useFoci';
import '../design/base.css';
import '../design/glass.css';

const hide = () => void getBridge().then((b) => b.api.hideSurface('pill'));

function PillWindow() {
  const s = useFociState();
  const surf = useSurface('pill', !('__TAURI_INTERNALS__' in window));
  const now = useNow(1000, surf.visible);
  const { notice, hold, release, clear } = useNotice(surf.visible);
  const api = useBridge()?.api;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  if (!s) return null;
  return (
    <Pill s={s} now={now} visible={surf.visible} near={surf.near}
      say={notice && api && { notice, api, hold, release, done: () => (clear(), hide()) }}
      onOpen={() => void getBridge().then((b) => b.api.showSurface('panel'))} />
  );
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PillWindow />
  </StrictMode>,
);
