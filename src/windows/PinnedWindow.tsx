import { api } from "../lib/bridge";
import { focusTone } from "../lib/focus";
import { formatClock } from "../lib/time";
import { useSnapshot } from "../hooks/useSnapshot";
import { useTicker } from "../hooks/useTicker";
import { CloseIcon } from "../components/Icon";
import { Ring } from "../components/Ring";
import s from "./pinned.module.css";

/** Pinned compact overlay: a timer that stays out of the way, dismissible. */
export default function PinnedWindow() {
  const { snapshot } = useSnapshot(5000);
  const tick = useTicker(1000);

  if (!snapshot) {
    return <div className={s.root} />;
  }

  const session = snapshot.session;
  const drift =
    session && session.status === "running" ? Math.max(0, (tick - snapshot.nowMs) / 1000) : 0;
  const elapsed = session ? session.elapsedSeconds + drift : 0;
  const remaining =
    session?.remainingSeconds != null ? Math.max(0, session.remainingSeconds - drift) : null;
  const progress = session?.plannedDurationS ? Math.min(1, elapsed / session.plannedDurationS) : 0;

  return (
    <div className={s.root}>
      <div className={s.pill}>
        <span className={s.grip} aria-hidden="true" />
        <Ring
          progress={progress}
          size={54}
          thickness={3}
          tone={focusTone(snapshot.focus.state) === "neutral" ? "neutral" : "accent"}
        >
          <span className={s.clock}>{formatClock(remaining ?? elapsed)}</span>
        </Ring>
        <span className={s.caption}>
          {session ? (session.status === "paused" ? "paused" : `${snapshot.plant.stage}`) : "idle"}
        </span>
        <button
          type="button"
          className={s.close}
          onClick={() => void api.unpin()}
          aria-label="Unpin timer"
        >
          <CloseIcon size={13} />
        </button>
      </div>
    </div>
  );
}
