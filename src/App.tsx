import EdgeWindow from "./windows/EdgeWindow";
import PanelWindow from "./windows/PanelWindow";
import PeekWindow from "./windows/PeekWindow";
import PinnedWindow from "./windows/PinnedWindow";

type Role = "edge" | "peek" | "panel" | "pinned";

function readRole(): Role {
  if (typeof window === "undefined") return "panel";
  const fromHash = window.location.hash.replace(/^#/, "");
  const fromQuery = new URLSearchParams(window.location.search).get("window");
  const role = (fromHash || fromQuery || "panel") as Role;
  return ["edge", "peek", "panel", "pinned"].includes(role) ? role : "panel";
}

export default function App() {
  const role = readRole();
  const className = `window-root window-root--${role}`;

  return (
    <div className={className} data-role={role}>
      {role === "edge" && <EdgeWindow />}
      {role === "peek" && <PeekWindow />}
      {role === "panel" && <PanelWindow />}
      {role === "pinned" && <PinnedWindow />}
    </div>
  );
}
