import type { ContributionDay } from "../lib/types";

const levelClass = ["l0", "l1", "l2", "l3", "l4"] as const;

function label(day: ContributionDay): string {
  const minutes = Math.round(day.focusedSeconds / 60);
  return `${day.dateKey}: ${minutes} focused min${minutes === 1 ? "" : "s"}`;
}

/**
 * Quiet yearly-style graph. Intensity is relative to the user's own daily
 * target; there is no ranking and no streak language.
 */
export function Contribution({ days }: { days: ContributionDay[] }) {
  const weeks: ContributionDay[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  return (
    <div
      className="contribution"
      role="img"
      aria-label="Focus intensity by day for the recent months"
    >
      {weeks.map((week, weekIndex) => (
        <div className="contribution__week" key={weekIndex}>
          {week.map((day) => (
            <span
              key={day.dateKey}
              className={`contribution__day contribution__day--${levelClass[day.level]}`}
              title={label(day)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
