import type { Bridge } from './index';
import type { GlowState } from './bindings';

/** In-memory bridge with the same contract as the Rust side. */
export function createMockBridge(initial: GlowState = { d: 0, phase: 'idle' }): Bridge {
  let state = initial;
  const listeners = new Set<(s: GlowState) => void>();
  return {
    kind: 'mock',
    getGlowState: async () => state,
    setDrift: async (d, phase) => {
      state = { d: Number.isNaN(d) ? 0 : Math.min(1, Math.max(0, d)), phase };
      listeners.forEach((l) => l(state));
      return state;
    },
    appInfo: async () => ({ version: '0.1.0-mock', debug: true }),
    onGlow: async (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
