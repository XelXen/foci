import { focusTone } from "../lib/focus";
import { useSnapshot } from "../hooks/useSnapshot";
import s from "./edge.module.css";

/**
 * Level 1: the ambient edge. Iconless, click-through, and quiet. It is the only
 * always-present surface, so it carries state and nothing else.
 */
export default function EdgeWindow() {
  const { snapshot } = useSnapshot(3000);
  const tone = snapshot ? focusTone(snapshot.focus.state) : "neutral";
  const active = Boolean(snapshot?.session);

  return (
    <div className={s.root} aria-hidden="true">
      <span className={s.capsule} data-tone={tone} data-active={active || undefined} />
    </div>
  );
}
