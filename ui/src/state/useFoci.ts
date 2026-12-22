// One hook per window: the latest FociState plus a 1 Hz "now" for countdowns.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getBridge, type AlarmView, type Bridge, type FociState, type Notice, type SessionView, type Surface, type SurfaceChanged } from '../bridge';
import { clamp01 } from '../design/format';
import { retry } from './retry';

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

/** The message beside the pill. It goes by itself, but never while the cursor is on
 *  it. The shell keeps the pill out for as long (`SAY_FOR` in shell.rs). */
export function useNotice(visible: boolean): { notice?: Notice; hold: () => void; release: () => void; clear: () => void } {
  const [notice, setNotice] = useState<Notice>();
  const timer = useRef<number>(undefined);
  const hold = useCallback(() => window.clearTimeout(timer.current), []);
  const goIn = useCallback((ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(undefined), ms);
  }, []);
  const release = useCallback(() => goIn(1500), [goIn]);
  const clear = useCallback(() => (hold(), setNotice(undefined)), [hold]);
  useEffect(() => {
    let off: (() => void) | undefined;
    void getBridge().then(async (b) => {
      off = await b.on.notice((n) => (setNotice(n), goIn(9000)));
    });
    return () => (off?.(), hold());
  }, [goIn, hold]);
  // A pill that went back in takes its message along.
  const [was, setWas] = useState(visible);
  if (was !== visible) {
    setWas(visible);
    if (!visible) setNotice(undefined);
  }
  return { notice, hold, release, clear };
}

/** What the block's clock shows: it stands still while nobody is there. */
const clockAt = (s: SessionView, now: number): number => s.awaySince ?? now;

/** Remaining ms in the current block (negative = overtime). */
export function blockRemaining(s: FociState | undefined, now: number): number | undefined {
  const x = s?.session;
  return x ? x.block.startedAt + x.block.plannedMs + x.block.pausedMs - clockAt(x, now) : undefined;
}

const SOON_MS = 60 * 60_000;

/** The next reminder, once it is less than an hour away. */
export function reminderSoon(s: FociState, now: number): AlarmView | undefined {
  const next = s.alarms[0];
  return next && next.at - now < SOON_MS ? next : undefined;
}

export function blockProgress(s: FociState | undefined, now: number): number {
  const b = s?.session?.block;
  if (!b || b.plannedMs <= 0) return 0;
  return clamp01(1 - (blockRemaining(s, now) ?? 0) / b.plannedMs);
}
