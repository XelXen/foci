// The one import the UI uses for IPC. In a Tauri webview it forwards to the
// generated bindings; in a plain browser (gallery, Playwright, vite dev) it
// uses the in-memory mock so every screen renders without the Rust side.
import type { AppInfo, GlowState, Phase } from './bindings';
import { createMockBridge } from './mock';

export type { AppInfo, GlowState, Phase } from './bindings';

export interface Bridge {
  readonly kind: 'tauri' | 'mock';
  getGlowState(): Promise<GlowState>;
  setDrift(d: number, phase: Phase): Promise<GlowState>;
  appInfo(): Promise<AppInfo>;
  onGlow(cb: (s: GlowState) => void): Promise<() => void>;
}

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function createTauriBridge(): Promise<Bridge> {
  const { commands, events } = await import('./bindings');
  return {
    kind: 'tauri',
    getGlowState: () => commands.getGlowState(),
    setDrift: (d, phase) => commands.setDrift(d, phase),
    appInfo: () => commands.appInfo(),
    onGlow: (cb) => events.glowUpdated.listen((e) => cb(e.payload.state)),
  };
}

let bridge: Promise<Bridge> | undefined;
export function getBridge(): Promise<Bridge> {
  bridge ??= isTauri() ? createTauriBridge() : Promise.resolve(createMockBridge());
  return bridge;
}

/** Drift as a finite number in [0, 1]. `null` (NaN over the wire) reads as 0. */
export const driftOf = (s: GlowState): number => Math.min(1, Math.max(0, s.d ?? 0));
