import { useState } from "react";

import { Ring } from "../components/Ring";
import { CheckIcon, PauseIcon, PlayIcon } from "../components/Icon";
import { api } from "../lib/bridge";
import { focusLabel } from "../lib/focus";
import { formatClock } from "../lib/time";
import { useTicker } from "../hooks/useTicker";
import type { Snapshot } from "../lib/types";
import m from "./modules.module.css";

interface Props {
  snapshot: Snapshot;
  receivedAt: number;
  refresh: () => Promise<void>;
}

/** The current intention, the session clock, and the actions that matter. */
export default function Now({ snapshot, receivedAt, refresh }: Props) {
  const tick = useTicker(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const session = snapshot.session;
  const drift =
    session && session.status === "running" ? Math.max(0, (tick - receivedAt) / 1000) : 0;
  const elapsed = session ? session.elapsedSeconds + drift : 0;
  const remaining =
    session?.remainingSeconds != null ? Math.max(0, session.remainingSeconds - drift) : null;
  const progress = session?.plannedDurationS ? Math.min(1, elapsed / session.plannedDurationS) : 0;
  const title = session?.intention ?? snapshot.nextTask?.title ?? "No intention yet";

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setConfirmEnd(false);
    }
  }

  function start(mode: "countdown" | "stopwatch", minutes: number | null) {
    void run(() =>
      api.startSession(
        mode,
        minutes,
        snapshot.nextTask?.title ?? null,
        snapshot.nextTask?.id ?? null,
      ),
    );
  }

  return (
    <section className={m.card} aria-labelledby="now-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="now-heading">
          Now
        </p>
        <span className={m.badge}>{session ? focusLabel(snapshot.focus.state) : "ready"}</span>
      </div>

      <div className={m.head}>
        <Ring
          progress={progress}
          size={64}
          thickness={3.5}
          tone={session?.status === "paused" ? "neutral" : "accent"}
        >
          <span className={m.clockSmall}>{session ? formatClock(remaining ?? elapsed) : "—"}</span>
        </Ring>
        <div className={m.headText}>
          <h2 className={m.heading}>{title}</h2>
          <p className={m.meta}>
            {session
              ? `${session.mode === "stopwatch" ? "Stopwatch" : `${Math.round((session.plannedDurationS ?? 0) / 60)} minute session`} · ${formatClock(elapsed)} elapsed`
              : snapshot.nextTask
                ? "Next up. Start when you are ready."
                : "Add a task, or start with a blank session."}
          </p>
        </div>
      </div>

      {!session ? (
        <div className={m.controls}>
          <button
            type="button"
            className={m.primary}
            disabled={busy}
            onClick={() => start("countdown", 25)}
          >
            <PlayIcon size={12} /> Start 25
          </button>
          <button
            type="button"
            className={m.ghost}
            disabled={busy}
            onClick={() => start("countdown", 50)}
          >
            50 min
          </button>
          <button
            type="button"
            className={m.ghost}
            disabled={busy}
            onClick={() => start("stopwatch", null)}
          >
            Stopwatch
          </button>
        </div>
      ) : (
        <div className={m.controls}>
          <button
            type="button"
            className={m.primary}
            disabled={busy}
            onClick={() =>
              void run(() =>
                session.status === "running" ? api.pauseSession() : api.resumeSession(),
              )
            }
          >
            {session.status === "running" ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
            {session.status === "running" ? "Pause" : "Resume"}
          </button>
          {session.plannedDurationS !== null && (
            <button
              type="button"
              className={m.ghost}
              disabled={busy}
              onClick={() => void run(() => api.extendSession(5))}
            >
              +5 min
            </button>
          )}
          <button
            type="button"
            className={m.ghost}
            disabled={busy}
            onClick={() => void run(() => api.finishSession(Boolean(session.taskId)))}
          >
            <CheckIcon size={12} /> Finish
          </button>
          <button
            type="button"
            className={`${m.ghost} ${m.danger}`}
            disabled={busy}
            onClick={() => {
              if (!confirmEnd) {
                setConfirmEnd(true);
                window.setTimeout(() => setConfirmEnd(false), 4000);
                return;
              }
              void run(() => api.abandonSession());
            }}
          >
            {confirmEnd ? "End without credit?" : "End early"}
          </button>
        </div>
      )}

      {session && snapshot.settings.observationEnabled && snapshot.activity.foregroundApp && (
        <p className={m.fine}>Foreground: {snapshot.activity.foregroundApp}</p>
      )}

      {snapshot.focus.offersCorrection && (
        <div className={m.form}>
          <p className={`${m.fine} ${m.grow}`}>{snapshot.focus.reason}</p>
          <button
            type="button"
            className={m.ghost}
            disabled={busy}
            onClick={() => void run(() => api.allowCurrentFocus())}
          >
            That’s my work
          </button>
        </div>
      )}

      {error && <p className={m.inlineError}>{error}</p>}
    </section>
  );
}
