import { Contribution } from "../components/Contribution";
import { formatMinutes } from "../lib/time";
import type { Snapshot } from "../lib/types";
import m from "./modules.module.css";

/** Trends, not verdicts. Intensity is relative to the user's own target. */
export default function Progress({ snapshot }: { snapshot: Snapshot }) {
  const target = snapshot.today.targetSeconds || snapshot.settings.dailyTargetMinutes * 60;
  const todayProgress = Math.min(1, snapshot.today.focusedSeconds / Math.max(1, target));

  return (
    <section className={m.card} aria-labelledby="progress-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="progress-heading">
          Progress
        </p>
        <span className={m.badge}>week</span>
      </div>

      <div className={m.statsRow}>
        <div className={m.stat}>
          <span className={m.statValue}>{formatMinutes(snapshot.week.focusedSeconds)}</span>
          <span className={m.statLabel}>focused</span>
        </div>
        <div className={m.stat}>
          <span className={m.statValue}>{snapshot.week.sessionsCompleted}</span>
          <span className={m.statLabel}>sessions</span>
        </div>
        <div className={m.stat}>
          <span className={m.statValue}>{snapshot.week.activeDays}</span>
          <span className={m.statLabel}>active days</span>
        </div>
      </div>

      <div className={m.bar} aria-hidden="true">
        <span className={m.barFill} style={{ width: `${Math.round(todayProgress * 100)}%` }} />
      </div>
      <p className={m.fine} style={{ marginTop: 6 }}>
        {formatMinutes(snapshot.today.focusedSeconds)} of {formatMinutes(target)} today
      </p>

      <Contribution days={snapshot.contribution} />

      <div className={m.contributionLegend} aria-hidden="true">
        <span className={m.legendSwatch} style={{ background: "rgba(255,255,255,0.05)" }} />
        <span>less</span>
        <span
          className={m.legendSwatch}
          style={{ background: "color-mix(in srgb, var(--accent) 44%, transparent)" }}
        />
        <span className={m.legendSwatch} style={{ background: "var(--accent)" }} />
        <span>target met</span>
      </div>
    </section>
  );
}
