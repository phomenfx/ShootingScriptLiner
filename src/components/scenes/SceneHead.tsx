/* A scene's heading in the lists of setups: folding, picking the scene, and what is at its end. */
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Scene } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

type SceneHeadProps = {
  scene: Scene;
  number: string;
  folded: boolean;
  /** Shown while folded. */
  count: number;
  /** What the scene is dragged by. */
  handle?: ReactNode;
  children?: ReactNode;
};

export function SceneHead({ scene, number, folded, count, handle, children }: SceneHeadProps) {
  const selected = useSessionStore((s) => s.selection?.kind === "scene" && s.selection.ids[0] === scene.id);
  const { select, setSceneCollapsed } = useSessionStore.getState();
  const fold = folded ? `Expand scene ${number}` : `Collapse scene ${number}`;
  return (
    <div
      role="row"
      tabIndex={0}
      className={selected ? "scene-row selected" : "scene-row"}
      onClick={() => select("scene", scene.id)}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && select("scene", scene.id)}
    >
      <button type="button" className="row-btn" title={fold} aria-label={fold} onClick={(e) => (e.stopPropagation(), setSceneCollapsed(scene.id, !folded))}>
        {folded ? <ChevronRight {...ICON} /> : <ChevronDown {...ICON} />}
      </button>
      {handle}
      <span className="scene-number">{number}</span>
      <span className="scene-heading setup-scene">{[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ") || "Untitled scene"}</span>
      {scene.heading.time && <span className="setup-time">{scene.heading.time}</span>}
      {folded && count > 0 && <span className="scene-count">{count}</span>}
      {children}
    </div>
  );
}
