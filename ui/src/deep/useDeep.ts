// The Deep's view for the panel: loaded once, refreshed when a block ends, a
// session starts or stops, a hatch arrives, or after the user's own actions.
import { useCallback, useEffect, useState } from 'react';
import { getBridge, type Commands, type DeepView, type FociState } from '../bridge';

export function useDeep(api: Commands, s: FociState, visible: boolean) {
  const [deep, setDeep] = useState<DeepView>();
  const refresh = useCallback(() => void api.getDeep().then(setDeep).catch(() => undefined), [api]);
  const phase = s.glow.phase;
  const blocks = s.session?.blocksDone ?? -1;
  useEffect(refresh, [refresh, phase, blocks, visible]);
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void getBridge().then(async (b) => {
      const o = await b.on.hatched(() => alive && refresh());
      if (alive) off = o;
      else o();
    });
    return () => {
      alive = false;
      off?.();
    };
  }, [refresh]);
  return { deep, setDeep, refresh };
}
