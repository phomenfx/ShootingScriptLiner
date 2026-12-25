/* What can be put on a setup's floor plan, in a row under the drawing tools. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Armchair, BrickWall, ChevronDown, Compass, DoorOpen, FlipHorizontal2, Grid2x2, Lightbulb, MoveRight, RulerDimensionLine, SquareDashed, UserRound, Video } from "lucide-react";
import * as commands from "../../commands";
import { PLAN_KINDS, PLAN_NAMES, type PlanKind } from "../../lib/planItems";
import { ROOM_NAMES, ROOM_SHAPES } from "../../lib/planWalls";
import { useDrawing, useSheetRef } from "../../stores/drawing";
import { findSheet } from "../../model/sheets";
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
  const roomShape = useSessionStore((s) => s.roomShape);
  const showSizes = useSessionStore((s) => s.showSizes);
  const scaled = !!findSheet(useDrawing(), useSheetRef())?.scale;
  const select = () => useSessionStore.getState().setActiveTool("select");
  const roomOn = tool === "plan" && kind === "room";
  /** The Room button puts down the shape last picked from its menu. */
  const room = (
    <span key="room" className="script-tool-group">
      <button type="button" className={roomOn ? "plan-tool on" : "plan-tool"} aria-pressed={roomOn} title={ROOM_NAMES[roomShape]} onClick={() => (roomOn ? select() : commands.pickPlanTool("room"))}>
        <SquareDashed size={15} strokeWidth={1.75} />
        <span>Room</span>
      </button>
      <Dropdown.Root modal={false}>
        <Dropdown.Trigger className="script-tool script-tool-more" aria-label="Pick a room shape">
          <ChevronDown size={12} strokeWidth={2} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content className="menu" align="start" sideOffset={4}>
            {ROOM_SHAPES.map((shape) => (
              <Dropdown.Item
                key={shape}
                className="menu-item"
                role="menuitemradio"
                aria-checked={shape === roomShape}
                onSelect={() => {
                  useSessionStore.getState().setRoomShape(shape);
                  commands.pickPlanTool("room");
                }}
              >
                <span className="menu-mark menu-mark-radio">{shape === roomShape ? "●" : ""}</span>
                <span className="menu-text">{ROOM_NAMES[shape]}</span>
              </Dropdown.Item>
            ))}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </span>
  );
  return (
    <div className="script-toolbar plan-toolbar" role="toolbar" aria-label="Floor plan items">
      {PLAN_KINDS.map((id) => {
        const Icon = ICONS[id];
        const on = tool === "plan" && kind === id;
        const button = (
          <button
            key={id}
            type="button"
            className={on ? "plan-tool on" : "plan-tool"}
            aria-pressed={on}
            title={PLAN_NAMES[id]}
            onClick={() => (on && id !== "axis" ? select() : commands.pickPlanTool(id))}
          >
            <Icon size={15} strokeWidth={1.75} />
            <span>{SHORT[id] ?? PLAN_NAMES[id]}</span>
          </button>
        );
        return id === "wall" ? [room, button] : button;
      })}
      <span className="script-sep" />
      <button
        type="button"
        className={showSizes && scaled ? "plan-tool on" : "plan-tool"}
        aria-pressed={showSizes && scaled}
        title={scaled ? "Write the length of every wall" : "Write the length of every wall. This plan has no scale yet."}
        onClick={commands.toggleSizes}
      >
        <RulerDimensionLine size={15} strokeWidth={1.75} />
        <span>Sizes</span>
      </button>
    </div>
  );
}
