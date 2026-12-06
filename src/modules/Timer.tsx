import { useState } from "react";

import { ClockIcon, PlusIcon } from "../components/Icon";
import { api } from "../lib/bridge";
import { formatDueLabel } from "../lib/time";
import type { Snapshot } from "../lib/types";
import { useTicker } from "../hooks/useTicker";
import m from "./modules.module.css";

interface Props {
  snapshot: Snapshot;
  refresh: () => Promise<void>;
}

const PRESETS = [
  { label: "25 min", minutes: 25 },
  { label: "5 min break", minutes: 5 },
  { label: "50 min", minutes: 50 },
  { label: "10 min break", minutes: 10 },
];

/** Timer presets and durable reminders. Both are deterministic app state. */
export default function TimerModule({ snapshot, refresh }: Props) {
  const tick = useTicker(30_000);
  const [custom, setCustom] = useState("30");
  const [reminder, setReminder] = useState("");
  const [reminderIn, setReminderIn] = useState("15");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    }
  }

  function startPreset(minutes: number) {
    if (snapshot.session) return;
    void run(() =>
      api.startSession(
        snapshot.focus.state === "intentional_break" ? "countdown" : "pomodoro",
        minutes,
        null,
        null,
      ),
    );
  }

  function startCustom(event: React.FormEvent) {
    event.preventDefault();
    const minutes = Number.parseInt(custom, 10);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      setError("Minutes must be between 1 and 600.");
      return;
    }
    startPreset(minutes);
  }

  function addReminder(event: React.FormEvent) {
    event.preventDefault();
    const title = reminder.trim();
    const minutes = Number.parseInt(reminderIn, 10);
    if (!title) {
      setError("A reminder needs a short label.");
      return;
    }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      setError("Reminder time must be between 1 and 1440 minutes from now.");
      return;
    }
    void run(async () => {
      await api.createReminder(title, minutes);
      setReminder("");
    });
  }

  return (
    <section className={m.card} aria-labelledby="timer-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="timer-heading">
          Timers
        </p>
        <span className={m.badge}>
          {snapshot.session
            ? snapshot.session.status === "paused"
              ? "paused"
              : "running"
            : "idle"}
        </span>
      </div>

      <div className={m.grid2}>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className={m.preset}
            disabled={busy || Boolean(snapshot.session)}
            onClick={() => startPreset(preset.minutes)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <form className={m.form} onSubmit={startCustom}>
        <ClockIcon size={14} className={m.fine} />
        <input
          className={m.smallInput}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
          inputMode="numeric"
          aria-label="Custom duration in minutes"
        />
        <button type="submit" className={m.ghost} disabled={busy || Boolean(snapshot.session)}>
          Start custom
        </button>
      </form>

      <div className={m.rowBetween} style={{ marginTop: 16 }}>
        <p className={m.label}>Reminders</p>
        <span className={m.badge}>local</span>
      </div>

      {snapshot.reminders.length > 0 ? (
        <ul className={m.list}>
          {snapshot.reminders.map((item) => (
            <li className={m.item} key={item.id}>
              <span className={m.itemTitle} title={item.title}>
                {item.title}
              </span>
              <span className={m.fine}>{formatDueLabel(item.scheduledAtMs, tick)}</span>
              <button
                type="button"
                className={m.itemAction}
                aria-label={`Cancel reminder ${item.title}`}
                style={{ opacity: 1 }}
                onClick={() => void run(() => api.cancelReminder(item.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={m.empty}>No reminders scheduled. Notifications need the device awake.</p>
      )}

      <form className={m.form} onSubmit={addReminder}>
        <input
          className={m.input}
          value={reminder}
          onChange={(event) => setReminder(event.target.value)}
          placeholder="Remind me to…"
          aria-label="Reminder title"
          maxLength={120}
        />
        <input
          className={m.smallInput}
          value={reminderIn}
          onChange={(event) => setReminderIn(event.target.value)}
          inputMode="numeric"
          aria-label="Minutes from now"
        />
        <button type="submit" className={m.ghost} disabled={busy} aria-label="Add reminder">
          <PlusIcon size={13} />
        </button>
      </form>

      {error && <p className={m.inlineError}>{error}</p>}
    </section>
  );
}
