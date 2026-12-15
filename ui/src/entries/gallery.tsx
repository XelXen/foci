import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Gallery } from '../gallery/Gallery';
import { GlowKey } from '../gallery/GlowKey';
import '../design/base.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {new URLSearchParams(location.search).has('key') ? <GlowKey /> : <Gallery />}
  </StrictMode>,
);
