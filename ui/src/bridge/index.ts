// The one import the UI uses for IPC. In a Tauri webview it forwards to the
// generated bindings; in a plain browser (gallery, Playwright, vite dev) it
// uses the in-memory mock, so every surface renders without the Rust side.
import type { InvokeOptions } from '@tauri-apps/api/core';
import type * as B from './bindings';
import { createMockBridge } from './mock';

export type {
  Achievement,
  ActivityClass,
  ActivityView_Serialize as ActivityView,
  AlarmView,
  AppInfo,
  AskResult,
  ChronicleView_Serialize as ChronicleView,
  CorrectionView_Serialize as CorrectionView,
  CreatureView_Serialize as CreatureView,
  DayStat,
  DecorView,
  DeepView_Serialize as DeepView,
  DiveView_Serialize as DiveView,
  FamilyView,
  FociState_Serialize as FociState,
  GenomeView as Genome,
  GlowState,
  GoalView,
  HatchView_Serialize as HatchView,
  InsightsView_Serialize as InsightsView,
  Notice,
  Observed,
  Phase,
  PlaceStat,
  PullView,
  Quest,
  Rarity,
  SessionRecap_Serialize as SessionRecap,
  SessionView_Serialize as SessionView,
  Settings_Serialize as Settings,
  SpeciesView,
  Surface,
  SurfaceChanged,
  TaskView,
  ThoughtView_Serialize as ThoughtView,
  Why,
  ZoneView,
} from './bindings';

type Strip<F> = F extends (...a: infer A) => infer R
  ? (...a: A extends [...infer P, (InvokeOptions | undefined)?] ? P : A) => R
  : never;
/** Generated commands without Tauri's trailing `options` parameter. */
export type Commands = { [K in keyof typeof B.commands]: Strip<(typeof B.commands)[K]> };

export interface Events {
  glow(cb: (s: B.GlowState) => void): Promise<() => void>;
  state(cb: (s: B.FociState_Serialize) => void): Promise<() => void>;
  surface(cb: (s: B.SurfaceChanged) => void): Promise<() => void>;
  notice(cb: (n: B.Notice) => void): Promise<() => void>;
  /** Adaptive ink: the background behind the glow is light. */
  ink(cb: (dark: boolean) => void): Promise<() => void>;
  /** A block hatched a creature. */
  hatched(cb: (h: B.HatchView_Serialize) => void): Promise<() => void>;
}

export interface Bridge {
  readonly kind: 'tauri' | 'mock';
  readonly api: Commands;
  readonly on: Events;
}

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function createTauriBridge(): Promise<Bridge> {
  const { commands, events } = await import('./bindings');
  const listen =
    <T>(ev: { listen: (cb: (e: { payload: T }) => void) => Promise<() => void> }) =>
    (cb: (p: T) => void) =>
      ev.listen((e) => cb(e.payload));
  return {
    kind: 'tauri',
    api: commands as unknown as Commands,
    on: {
      glow: (cb) => listen(events.glowUpdated)((p) => cb(p.state)),
      state: (cb) => listen(events.stateUpdated)((p) => cb(p.state as B.FociState_Serialize)),
      surface: (cb) => listen(events.surfaceChanged)(cb),
      notice: (cb) => listen(events.notice)(cb),
      ink: (cb) => listen(events.inkChanged)((p) => cb(p.dark)),
      hatched: (cb) => listen(events.hatched)((p) => cb(p.hatch as B.HatchView_Serialize)),
    },
  };
}

let bridge: Promise<Bridge> | undefined;
export function getBridge(): Promise<Bridge> {
  bridge ??= isTauri() ? createTauriBridge() : Promise.resolve(createMockBridge());
  return bridge;
}

/** Drift as a finite number in [0, 1]. `null` (NaN over the wire) reads as 0. */
export const driftOf = (s: B.GlowState): number => Math.min(1, Math.max(0, s.d ?? 0));

/** On a break, or without a session, there is nothing to drift from: the light rests. */
export const isResting = (s: B.GlowState): boolean => s.phase === 'break' || s.phase === 'idle';
