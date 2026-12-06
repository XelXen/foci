import { useEffect, useState } from "react";

import { api } from "../lib/bridge";
import { focusLabel } from "../lib/focus";
import { useSnapshot } from "../hooks/useSnapshot";
import Ask from "../modules/Ask";
import GardenModule from "../modules/GardenModule";
import Now from "../modules/Now";
import Progress from "../modules/Progress";
import SettingsView from "../modules/SettingsView";
import Tasks from "../modules/Tasks";
import TimerModule from "../modules/Timer";
import { CloseIcon, PinIcon } from "../components/Icon";
import s from "./panel.module.css";

/** Level 3: the modular panel, derived entirely from the core snapshot. */
export default function PanelWindow() {
  const { snapshot, error, receivedAt, refresh } = useSnapshot(10_000);
  const [view, setView] = useState<"panel" | "settings">("panel");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void api.closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) {
    return (
      <div className={s.shell}>
        <div className={s.errorCard} role="alert">
          <p className={s.errorTitle}>foci could not read its local data</p>
          <p className={s.errorBody}>{error}</p>
          <button type="button" className={s.textButton} onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className={s.shell}>
        <div className={s.loading} aria-busy="true" aria-label="Loading foci" />
      </div>
    );
  }

  const modules: Record<string, React.ReactNode> = {
    now: <Now key="now" snapshot={snapshot} receivedAt={receivedAt} refresh={refresh} />,
    tasks: <Tasks key="tasks" snapshot={snapshot} refresh={refresh} />,
    timer: <TimerModule key="timer" snapshot={snapshot} refresh={refresh} />,
    garden: <GardenModule key="garden" snapshot={snapshot} />,
    progress: <Progress key="progress" snapshot={snapshot} />,
    ask: <Ask key="ask" snapshot={snapshot} refresh={refresh} />,
  };

  const ordered = [...snapshot.layout]
    .sort((a, b) => a.position - b.position)
    .filter((widget) => widget.isVisible && modules[widget.widgetId]);

  return (
    <div
      className={s.shell}
      data-motion={snapshot.settings.reducedMotion === "full" ? "full" : undefined}
    >
      <header className={s.header} data-tauri-drag-region>
        <div className={s.brand} data-tauri-drag-region>
          <span className={s.mark} data-tone={snapshot.focus.state} aria-hidden="true" />
          <span className={s.brandText} data-tauri-drag-region>
            <span className={s.wordmark}>foci</span>
            <span className={s.stateLabel}>{focusLabel(snapshot.focus.state)}</span>
          </span>
        </div>
        <div className={s.actions}>
          {snapshot.session && (
            <button
              type="button"
              className={s.iconButton}
              onClick={() => void api.pin()}
              aria-label="Pin compact timer"
              title="Pin compact timer"
            >
              <PinIcon size={15} />
            </button>
          )}
          <button
            type="button"
            className={s.iconButton}
            onClick={() => setView(view === "settings" ? "panel" : "settings")}
            aria-label={view === "settings" ? "Back to panel" : "Settings"}
            aria-pressed={view === "settings"}
            title={view === "settings" ? "Back" : "Settings"}
          >
            <span className={s.gearGlyph} aria-hidden="true">
              {view === "settings" ? "‹" : "⚙"}
            </span>
          </button>
          <button
            type="button"
            className={s.iconButton}
            onClick={() => void api.closePanel()}
            aria-label="Close panel"
            title="Close"
          >
            <CloseIcon size={15} />
          </button>
        </div>
      </header>

      {!snapshot.native && (
        <p className={s.previewBadge}>Browser preview — changes are not saved</p>
      )}

      <div className={s.body}>
        {view === "settings" ? (
          <SettingsView snapshot={snapshot} refresh={refresh} onClose={() => setView("panel")} />
        ) : (
          ordered.map((widget) => modules[widget.widgetId])
        )}
      </div>

      <footer className={s.footer}>
        <span className={s.footerText}>{snapshot.focus.reason}</span>
      </footer>
    </div>
  );
}
