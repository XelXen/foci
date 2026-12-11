// Procedural stand-ins for the three review backdrops (light photo, dark photo,
// busy UI). Replace with real images in docs/design/backdrops/ when available.
import type { CSSProperties } from 'react';

export type BackdropName = 'light' | 'dark' | 'busy';

export const backdrops: Record<BackdropName, CSSProperties> = {
  light: {
    background:
      'radial-gradient(120% 80% at 20% 10%, #fff7e8 0%, transparent 60%),' +
      'radial-gradient(90% 70% at 90% 80%, #cfe3f2 0%, transparent 70%),' +
      'linear-gradient(170deg, #e9eef2 0%, #d8d2c4 55%, #b9ae98 100%)',
  },
  dark: {
    background:
      'radial-gradient(70% 50% at 30% 30%, #1d2a3d 0%, transparent 70%),' +
      'radial-gradient(60% 60% at 80% 85%, #2a1d2f 0%, transparent 70%),' +
      'linear-gradient(180deg, #0a0d14 0%, #07080c 100%)',
  },
  busy: {
    background:
      'repeating-linear-gradient(180deg, transparent 0 14px, rgba(0,0,0,0.0) 14px 15px),' +
      'linear-gradient(90deg, #ffffff 0 38%, #1e1f24 38% 100%)',
    backgroundSize: 'auto, auto',
  },
};

/** Overlay of fake text lines for the busy backdrop. */
export const busyLines: CSSProperties = {
  position: 'absolute',
  inset: 0,
  background:
    'repeating-linear-gradient(180deg, transparent 0 9px, rgba(90,150,255,0.55) 9px 12px, transparent 12px 22px),' +
    'repeating-linear-gradient(180deg, transparent 0 15px, rgba(230,180,90,0.5) 15px 18px, transparent 18px 33px)',
  maskImage: 'repeating-linear-gradient(90deg, #000 0 60%, transparent 60% 100%)',
  backgroundSize: '100% 22px, 100% 33px',
};
