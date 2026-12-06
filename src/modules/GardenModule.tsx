import { Plant } from "../components/Plant";
import { formatMinutes } from "../lib/time";
import type { Snapshot } from "../lib/types";
import m from "./modules.module.css";

/** Growth is cumulative; vitality is a gentle indicator, never a punishment. */
export default function GardenModule({ snapshot }: { snapshot: Snapshot }) {
  const plant = snapshot.plant;
  const toNext = plant.nextStageAt === null ? 0 : plant.nextStageAt - plant.growthPoints;

  return (
    <section className={m.card} aria-labelledby="garden-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="garden-heading">
          Garden
        </p>
        <span className={m.badge}>{plant.dormant ? "dormant" : `${plant.vitality}% vitality`}</span>
      </div>

      <div className={m.gardenRow}>
        <Plant plant={plant} size={104} />
        <div className={m.gardenText}>
          <p className={m.stageName}>{plant.stage}</p>
          <p className={m.meta}>
            {plant.growthPoints} growth points · {formatMinutes(snapshot.today.focusedSeconds)}{" "}
            today
          </p>
          <div className={m.bar} aria-hidden="true">
            <span
              className={m.barFill}
              style={{ width: `${Math.round(plant.stageProgress * 100)}%` }}
            />
          </div>
          <p className={m.fine} style={{ marginTop: 6 }}>
            {plant.nextStageAt === null
              ? "Fully grown. Growth keeps accumulating."
              : `${toNext} points to the next stage.`}
          </p>
        </div>
      </div>

      <p className={m.fine} style={{ marginTop: 10 }}>
        {snapshot.pointsToday}/{plant.dailyPointCap} points earned today. Rest days never remove
        growth.
      </p>
    </section>
  );
}
