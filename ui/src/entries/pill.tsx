import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { getBridge } from '../bridge';
import { Pill } from '../components/Pill';
import { useFociState, useNotice, useNow, useSurface } from '../state/useFoci';
import '../design/base.css';
import '../design/glass.css';

function PillWindow() {
  const s = useFociState();
  const now = useNow();
  const surf = useSurface('pill', !('__TAURI_INTERNALS__' in window));
  const notice = useNotice();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && void getBridge().then((b) => b.api.hideSurface('pill'));
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  if (!s) return null;
  return (
    <Pill s={s} now={now} visible={surf.visible} near={surf.near} notice={notice}
      onOpen={() => void getBridge().then((b) => b.api.showSurface('panel'))} />
  );
}

document.body.classList.add('transparent');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PillWindow />
  </StrictMode>,
);
