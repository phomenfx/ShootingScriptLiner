/* What can be put on a setup's floor plan, in a row over the drawing tools. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Armchair, Asterisk, BrickWall, ChevronDown, Compass, DoorOpen, FlipHorizontal2, Grid2x2, Lightbulb, MoveRight, SquareDashed, UserRound, Video } from "lucide-react";
import type { ReactNode } from "react";
import * as commands from "../../commands";
import { PLAN_KINDS, PLAN_NAMES, type PlanKind, type PlanTool } from "../../lib/planItems";
import { ROOM_NAMES, ROOM_SHAPES } from "../../lib/planWalls";
import { useProjectStore } from "../../stores/projectStore";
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
  stand: Asterisk,
  north: Compass,
};
const SHORT: Partial<Record<PlanKind, string>> = { move: "Move", axis: "180°", north: "North" };

/** The small menu beside a tool, picking what it puts down. */
function ToolMenu({ label, items }: { label: string; items: { label: string; checked: boolean; onSelect: () => void }[] }) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger className="script-tool script-tool-more" aria-label={label} title={label}>
        <ChevronDown size={12} strokeWidth={2} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" align="start" sideOffset={4}>
          {items.map((item) => (
            <Dropdown.Item key={item.label} className="menu-item" role="menuitemradio" aria-checked={item.checked} onSelect={item.onSelect}>
              <span className="menu-mark menu-mark-radio">{item.checked ? "●" : ""}</span>
              <span className="menu-text">{item.label}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export function PlanToolbar() {
  const tool = useSessionStore((s) => s.activeTool);
  const kind = useSessionStore((s) => s.planKind);
  const roomShape = useSessionStore((s) => s.roomShape);
  const several = useSessionStore((s) => s.placeSeveral);
  const nextActor = useSessionStore((s) => s.nextActor);
  const project = useProjectStore((s) => s.project);
  const cast = commands.castForPlan(project).slice(0, 30);

  const button = (id: PlanTool, Icon: typeof Video, name: string, title: string) => {
    const on = tool === "plan" && kind === id;
    // Walls always come one after another, and there is one 180° line.
    const holds = id !== "wall" && id !== "axis";
    return (
      <button
        key={id}
        type="button"
        className={`plan-tool${on ? " on" : ""}${on && several ? " held" : ""}`}
        aria-pressed={on}
        title={holds ? `${title}. Double-click to place several.` : title}
        onClick={() => (on && id !== "axis" ? useSessionStore.getState().setActiveTool("select") : commands.pickPlanTool(id))}
        onDoubleClick={holds ? () => commands.pickPlanTool(id, { several: true }) : undefined}
      >
        <Icon size={15} strokeWidth={1.75} />
        <span>{name}</span>
      </button>
    );
  };
  const group = (id: PlanTool, main: ReactNode, menu: ReactNode) => (
    <span key={id} className="script-tool-group">
      {main}
      {menu}
    </span>
  );
  /** The Room button puts down the shape last picked from its menu. */
  const room = group(
    "room",
    button("room", SquareDashed, "Room", ROOM_NAMES[roomShape]),
    <ToolMenu
      label="Pick a room shape"
      items={ROOM_SHAPES.map((shape) => ({
        label: ROOM_NAMES[shape],
        checked: shape === roomShape,
        onSelect: () => {
          useSessionStore.getState().setRoomShape(shape);
          commands.pickPlanTool("room");
        },
      }))}
    />
  );
  return (
    <div className="script-toolbar plan-toolbar" role="toolbar" aria-label="Floor plan items">
      {PLAN_KINDS.map((id) => {
        const main = button(id, ICONS[id], SHORT[id] ?? PLAN_NAMES[id], id === "move" ? "Movement: where something goes next, or an arrow between two items" : PLAN_NAMES[id]);
        if (id === "wall") return [<span key="set" className="script-sep" />, room, main];
        if (id !== "actor" || cast.length === 0) return main;
        return group(
          id,
          main,
          <ToolMenu label="Pick who from the cast" items={cast.map((name) => ({ label: name, checked: tool === "plan" && kind === "actor" && nextActor === name, onSelect: () => commands.pickPlanTool("actor", { actor: name }) }))} />
        );
      })}
    </div>
  );
}
