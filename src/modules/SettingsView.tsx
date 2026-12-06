import { useState } from "react";

import { api } from "../lib/bridge";
import type { Snapshot } from "../lib/types";
import m from "./modules.module.css";

interface Props {
  snapshot: Snapshot;
  refresh: () => Promise<void>;
  onClose: () => void;
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  hint?: string;
}) {
  return (
    <div className={m.toggleRow}>
      <div className={m.toggleText}>
        <span className={m.toggleTitle}>{label}</span>
        {hint && <span className={m.toggleHint}>{hint}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={m.switch}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

/**
 * Settings expose only behaviour that exists in this build. Observation is real
 * but off by default, and everything it samples is named next to the toggle.
 */
export default function SettingsView({ snapshot, refresh, onClose }: Props) {
  const [edge, setEdge] = useState(snapshot.settings.edgeEnabled);
  const [activation, setActivation] = useState(snapshot.settings.edgeActivationPx);
  const [target, setTarget] = useState(String(snapshot.settings.dailyTargetMinutes));
  const [excluded, setExcluded] = useState(snapshot.settings.excludedApps);
  const [exported, setExported] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(action: () => Promise<unknown>) {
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

  return (
    <section className={m.card} aria-labelledby="settings-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="settings-heading">
          Settings
        </p>
        <button type="button" className={m.ghost} onClick={onClose}>
          Back
        </button>
      </div>

      <Toggle
        label="Edge presence"
        hint="A quiet indicator at the screen edge. Turning it off removes the hit area too."
        checked={edge}
        onChange={(next) => {
          setEdge(next);
          void save(() => api.configureEdge(next, activation));
        }}
      />

      <div className={m.toggleRow}>
        <div className={m.toggleText}>
          <span className={m.toggleTitle}>Reveal distance</span>
          <span className={m.toggleHint}>{activation}px from the edge</span>
        </div>
        <input
          type="range"
          min={4}
          max={40}
          step={2}
          value={activation}
          className={m.range}
          aria-label="Edge reveal distance in pixels"
          onChange={(event) => setActivation(Number(event.target.value))}
          onPointerUp={() => void save(() => api.configureEdge(edge, activation))}
          onKeyUp={() => void save(() => api.configureEdge(edge, activation))}
        />
      </div>

      <div className={m.toggleRow}>
        <div className={m.toggleText}>
          <span className={m.toggleTitle}>Daily target</span>
          <span className={m.toggleHint}>
            Used for contribution intensity, never for scoring you
          </span>
        </div>
        <input
          className={m.smallInput}
          value={target}
          inputMode="numeric"
          aria-label="Daily target minutes"
          onChange={(event) => setTarget(event.target.value)}
          onBlur={() => {
            const minutes = Number.parseInt(target, 10);
            if (!Number.isFinite(minutes) || minutes < 15 || minutes > 720) {
              setError("Daily target must be between 15 and 720 minutes.");
              setTarget(String(snapshot.settings.dailyTargetMinutes));
              return;
            }
            void save(() => api.setSetting("daily_target_minutes", String(minutes)));
          }}
        />
      </div>

      <Toggle
        label="Desktop notifications"
        hint="Reminders are ordinary notifications; the device must be awake."
        checked={snapshot.settings.notificationsEnabled}
        onChange={(next) =>
          void save(() => api.setSetting("notifications_enabled", next ? "true" : "false"))
        }
      />

      <Toggle
        label="Foreground app observation"
        hint="Reads only the foreground process name, every 5 seconds. No screenshots, keystrokes, or clipboard."
        checked={snapshot.settings.observationEnabled}
        onChange={(next) =>
          void save(() => api.setSetting("observation_enabled", next ? "true" : "false"))
        }
      />

      {snapshot.settings.observationEnabled && (
        <>
          <div className={m.toggleRow}>
            <div className={m.toggleText}>
              <span className={m.toggleTitle}>Off-task apps</span>
              <span className={m.toggleHint}>
                Process or title fragments, comma separated (steam.exe, youtube)
              </span>
            </div>
            <input
              className={m.input}
              style={{ maxWidth: 168 }}
              value={excluded}
              placeholder="steam.exe, discord"
              aria-label="Off-task apps, comma separated"
              onChange={(event) => setExcluded(event.target.value)}
              onBlur={() => {
                if (excluded === snapshot.settings.excludedApps) {
                  return;
                }
                void save(() => api.setSetting("excluded_apps", excluded));
              }}
            />
          </div>

          <Toggle
            label="Match window titles"
            hint="Off by default. Titles are compared locally and never stored or sent."
            checked={snapshot.settings.foregroundTitles}
            onChange={(next) =>
              void save(() => api.setSetting("foreground_titles", next ? "true" : "false"))
            }
          />

          <p className={m.fine}>
            {snapshot.activity.foregroundApp
              ? `Foreground now: ${snapshot.activity.foregroundApp}`
              : "Waiting for the first sample (every 5 seconds)."}
          </p>
        </>
      )}

      <div className={m.toggleRow}>
        <div className={m.toggleText}>
          <span className={m.toggleTitle}>Motion</span>
          <span className={m.toggleHint}>System preference always wins</span>
        </div>
        <select
          className={m.smallInput}
          value={snapshot.settings.reducedMotion}
          aria-label="Motion intensity"
          onChange={(event) =>
            void save(() => api.setSetting("reduced_motion", event.target.value))
          }
        >
          <option value="system">System</option>
          <option value="reduced">Reduced</option>
          <option value="full">Full</option>
        </select>
      </div>

      <div className={m.rowBetween} style={{ marginTop: 14 }}>
        <p className={m.label}>Your data</p>
        <span className={m.badge}>local only</span>
      </div>

      <div className={m.controls}>
        <button
          type="button"
          className={m.ghost}
          disabled={busy}
          onClick={() =>
            void save(async () => {
              setExported(await api.exportData());
            })
          }
        >
          Export JSON
        </button>
        <button
          type="button"
          className={`${m.ghost} ${m.danger}`}
          disabled={busy}
          onClick={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              window.setTimeout(() => setConfirmDelete(false), 5000);
              return;
            }
            setConfirmDelete(false);
            void save(async () => {
              await api.deleteAll();
              setExported(null);
            });
          }}
        >
          {confirmDelete ? "Delete everything?" : "Delete local data"}
        </button>
      </div>

      {exported && (
        <textarea className={m.export} readOnly value={exported} aria-label="Exported data" />
      )}

      {error && <p className={m.inlineError}>{error}</p>}

      <p className={m.fine} style={{ marginTop: 12 }}>
        Screens are never captured, keys are never logged, and no telemetry leaves this device.
      </p>
    </section>
  );
}
