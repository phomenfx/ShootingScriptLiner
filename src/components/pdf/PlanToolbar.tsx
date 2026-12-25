/* What can be put on a setup's floor plan, in a row under the drawing tools. */
import { Armchair, BrickWall, Compass, DoorOpen, FlipHorizontal2, Grid2x2, Lightbulb, MoveRight, UserRound, Video } from "lucide-react";
import * as commands from "../../commands";
import { PLAN_KINDS, PLAN_NAMES, type PlanKind } from "../../lib/planItems";
import { useSessionStore } from "../../stores/sessionStore";

const ICONS: Record<PlanKind, typeof Video> = {
  camera: Video,
  actor: UserRound,
  light: Lightbulb,
  move: MoveRight,
  axis: FlipHorizontal2,
  wall: BrickWall,
  door: DoorOpen,
  window: Grid2x2,
  furniture: Armchair,
  north: Compass,
};
const SHORT: Partial<Record<PlanKind, string>> = { move: "Move", north: "North" };

export function PlanToolbar() {
  const tool = useSessionStore((s) => s.activeTool);
  const kind = useSessionStore((s) => s.planKind);
  return (
    <div className="script-toolbar plan-toolbar" role="toolbar" aria-label="Floor plan items">
      {PLAN_KINDS.map((id) => {
        const Icon = ICONS[id];
        const on = tool === "plan" && kind === id;
        return (
          <button
            key={id}
            type="button"
            className={on ? "plan-tool on" : "plan-tool"}
            aria-pressed={on}
            title={PLAN_NAMES[id]}
            onClick={() => (id === "axis" ? commands.addAxis() : on ? useSessionStore.getState().setActiveTool("select") : useSessionStore.getState().setPlanKind(id))}
          >
            <Icon size={15} strokeWidth={1.75} />
            <span>{SHORT[id] ?? PLAN_NAMES[id]}</span>
          </button>
        );
      })}
    </div>
  );
}
