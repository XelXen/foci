import { useCallback, useEffect, useRef, useState } from "react";

import { api, isNative } from "../lib/bridge";
import type { Snapshot } from "../lib/types";

interface SnapshotState {
  snapshot: Snapshot | null;
  error: string | null;
  receivedAt: number;
  refresh: () => Promise<void>;
}

/**
 * Snapshot is derived from the Rust core. Events only trigger a re-read; the
 * renderer never owns focus/session truth.
 */
export function useSnapshot(pollMs = 0): SnapshotState {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await api.bootstrap();
      if (!mounted.current) return;
      setSnapshot(next);
      setReceivedAt(Date.now());
      setError(null);
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (!isNative) return;
    let dispose: (() => void) | undefined;
    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const unlisten = await listen("foci://changed", () => void refresh());
      const reminder = await listen("foci://reminder", () => void refresh());
      dispose = () => {
        unlisten();
        reminder();
      };
    })();
    return () => dispose?.();
  }, [refresh]);

  useEffect(() => {
    if (pollMs <= 0) return;
    const timer = window.setInterval(() => void refresh(), pollMs);
    return () => window.clearInterval(timer);
  }, [pollMs, refresh]);

  return { snapshot, error, receivedAt, refresh };
}
