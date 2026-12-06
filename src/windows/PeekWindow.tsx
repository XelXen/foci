import { useEffect } from "react";

import { api } from "../lib/bridge";
import { focusTone } from "../lib/focus";
import { formatClock } from "../lib/time";
import { useSnapshot } from "../hooks/useSnapshot";
import { useTicker } from "../hooks/useTicker";
import { LeafIcon, PanelIcon, PauseIcon, PinIcon, PlayIcon } from "../components/Icon";
import { Ring } from "../components/Ring";
import s from "./peek.module.css";

/**
 * Level 2: magnetic peek. Icon-first, no sentences, and it collapses on leave
 * after the native poll's grace period has already prevented edge flicker.
 */
export default function PeekWindow() {
  const { snapshot } = useSnapshot(2000);
  const tick = useTicker(1000);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void api.hidePeek();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!snapshot) {
    return <div className={s.root} />;
  }

  const session = snapshot.session;
  const tone = focusTone(snapshot.focus.state);
  const elapsed = session
    ? session.elapsedSeconds +
      (session.status === "running" ? Math.max(0, (tick - snapshot.nowMs) / 1000) : 0)
    : 0;
  const progress = session
    ? session.plannedDurationS
      ? Math.min(1, elapsed / session.plannedDurationS)
      : (elapsed % 3600) / 3600
    : 0;
  const remaining = session?.remainingSeconds ?? null;
  const display = session
    ? formatClock(
        remaining === null
          ? elapsed
          : Math.max(0, remaining - Math.max(0, (tick - snapshot.nowMs) / 1000)),
      )
    : "";

  async function toggleTimer() {
    if (!snapshot) return;
    if (!snapshot.session) {
      await api.startSession(
        "countdown",
        25,
        snapshot.nextTask?.title ?? null,
        snapshot.nextTask?.id ?? null,
      );
      return;
    }
    if (snapshot.session.status === "running") await api.pauseSession();
    else await api.resumeSession();
  }

  return (
    <div
      className={s.root}
      onMouseLeave={() => {
        void api.hidePeek();
      }}
    >
      <div className={s.pill}>
        <span className={s.stateDot} data-tone={tone} title={snapshot.focus.reason} />

        <button
          type="button"
          className={s.iconButton}
          onClick={() => void toggleTimer()}
          aria-label={
            snapshot.session?.status === "running" ? "Pause session" : "Start focus session"
          }
        >
          <Ring
            progress={progress}
            size={40}
            thickness={2.5}
            tone={tone === "neutral" ? "neutral" : "accent"}
          >
            {snapshot.session ? <span className={s.clock}>{display}</span> : <PlayIcon size={13} />}
          </Ring>
        </button>

        <button
          type="button"
          className={s.iconButton}
          onClick={() => void api.openPanel()}
          aria-label={
            snapshot.nextTask
              ? `Open panel. Next task: ${snapshot.nextTask.title}`
              : "Open foci panel"
          }
        >
          <PanelIcon size={17} />
          {snapshot.nextTask && <span className={s.badge} aria-hidden="true" />}
        </button>

        <span className={s.glyph} aria-hidden="true" title={`${snapshot.plant.stage} plant`}>
          <LeafIcon size={17} />
        </span>

        <div className={s.footer}>
          {snapshot.session && (
            <button
              type="button"
              className={s.iconButton}
              onClick={() => void api.pin()}
              aria-label="Pin compact timer"
            >
              <PinIcon size={15} />
            </button>
          )}
          <button
            type="button"
            className={s.iconButton}
            onClick={() => void toggleTimer()}
            aria-label={
              snapshot.session?.status === "running" ? "Pause session" : "Start focus session"
            }
          >
            {snapshot.session?.status === "running" ? (
              <PauseIcon size={14} />
            ) : (
              <PlayIcon size={14} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
