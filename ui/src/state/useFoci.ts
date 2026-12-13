import { retry } from './retry';
// One hook per window: the latest FociState plus a 1 Hz "now" for countdowns.
import { useEffect, useState } from 'react';
import { getBridge, type Bridge, type FociState, type Notice, type Surface, type SurfaceChanged } from '../bridge';

export function useBridge(): Bridge | undefined {
  const [b, setB] = useState<Bridge>();
  useEffect(() => void getBridge().then(setB), []);
  return b;
}

export function useFociState(): FociState | undefined {
  const [s, setS] = useState<FociState>();
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void getBridge().then(async (b) => {
      // Listen first, then read: an update between the two is never lost.
      const o1 = await b.on.state((x) => alive && setS(x));
      const o2 = await b.on.glow((g) => alive && setS((p) => (p ? { ...p, glow: g } : p)));
      off = () => (o1(), o2());
      const first = await retry(() => b.api.getState());
      if (alive) setS((p) => p ?? first);
    });
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  return s;
}

/** A ticking clock. Paused while `active` is false (a hidden window renders nothing). */
export function useNow(periodMs = 1000, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, periodMs);
    return () => (window.clearTimeout(first), window.clearInterval(t));
  }, [periodMs, active]);
  return now;
}

export function useSurface(surface: Surface, initial: boolean): SurfaceChanged & { ready: boolean } {
  const [s, setS] = useState<SurfaceChanged & { ready: boolean }>({ surface, visible: initial, near: true, ready: false });
  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      let heard = false;
      off = await b.on.surface((x) => {
        if (x.surface !== surface) return;
        heard = true;
        setS({ ...x, ready: true });
      });
      // The native window may have been shown before this listener existed.
      if (b.kind === 'tauri') {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const shown = await getCurrentWindow().isVisible();
        if (!heard) setS((p) => ({ ...p, visible: shown, ready: true }));
      } else {
        setS((p) => ({ ...p, ready: true }));
      }
    });
    return () => off?.();
  }, [surface]);
  return s;
}

export function useNotice(ttlMs = 6000): Notice | undefined {
  const [n, setN] = useState<Notice>();
  useEffect(() => {
    let off: (() => void) | undefined;
    let t: number | undefined;
    void getBridge().then(async (b) => {
      off = await b.on.notice((x) => {
        setN(x);
        window.clearTimeout(t);
        t = window.setTimeout(() => setN(undefined), ttlMs);
      });
    });
    return () => {
      off?.();
      window.clearTimeout(t);
    };
  }, [ttlMs]);
  return n;
}

/** Remaining ms in the current block (negative = overtime). */
export function blockRemaining(s: FociState | undefined, now: number): number | undefined {
  const b = s?.session?.block;
  return b ? b.startedAt + b.plannedMs - now : undefined;
}

export function blockProgress(s: FociState | undefined, now: number): number {
  const b = s?.session?.block;
  if (!b || b.plannedMs <= 0) return 0;
  return Math.min(1, Math.max(0, (now - b.startedAt) / b.plannedMs));
}
