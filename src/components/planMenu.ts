import * as commands from "../commands";
import type { Point } from "../lib/geometry";
import { LIGHT_TYPES } from "../lib/planLights";
import { PLAN_NAMES, type PlanKind } from "../lib/planItems";
import { ROOM_NAMES, ROOM_SHAPES } from "../lib/planWalls";
import type { Mark } from "../model/types";
import { useProjectStore } from "../stores/projectStore";
import type { ContextMenuItem } from "./ContextMenu";

/** What can be done to what is picked on a floor plan, shared by every menu that offers it. Empty anywhere else. */
export function planActions(marks: Mark[]): { label: string; hint?: string; onSelect: () => void }[] {
  const setup = commands.planSetup();
  if (!setup || marks.length === 0) return [];
  const one = marks.length === 1 && marks[0]!.kind === "shape" ? marks[0]! : undefined;
  const sharing = commands.sharingOf(useProjectStore.getState().project, setup, marks);
  return [
    ...(one?.shape === "camera" ? [{ label: "New shot from this camera", hint: "Adds it to this setup and the shot list.", onSelect: () => commands.newShotFromCamera(one.id) }] : []),
    ...(one?.shape === "axis" ? [{ label: "Flip to the other side", onSelect: () => commands.flipItem(one.id) }] : []),
    ...(one?.shape === "door" ? [{ label: "Open to the other side", onSelect: () => commands.flipItem(one.id) }] : []),
    ...(sharing ? commands.sharingActions(sharing).map(({ label, hint, run }) => ({ label, hint, onSelect: run })) : []),
  ];
}

/** New: every floor plan item, put down where the menu was opened. Empty anywhere else. */
export function newItemMenu(at: Point): ContextMenuItem[] {
  if (!commands.planSetup()) return [];
  const item = (kind: PlanKind): ContextMenuItem => ({ label: PLAN_NAMES[kind], onSelect: () => commands.addPlanItem(kind, at) });
  const cast = commands.castForPlan(useProjectStore.getState().project).slice(0, 30);
  const actor: ContextMenuItem =
    cast.length === 0
      ? item("actor")
      : {
          label: PLAN_NAMES.actor,
          sub: [...cast.map((label) => ({ label, onSelect: () => commands.addPlanItem("actor", at, { label }) })), "separator", { label: "Someone else", onSelect: () => commands.addPlanItem("actor", at) }],
        };
  return [
    {
      label: "New",
      sub: [
        item("camera"),
        actor,
        { label: PLAN_NAMES.light, sub: LIGHT_TYPES.map((light) => ({ label: light, onSelect: () => commands.addPlanItem("light", at, { light }) })) },
        item("move"),
        item("axis"),
        "separator",
        { label: "Room", sub: ROOM_SHAPES.map((shape) => ({ label: ROOM_NAMES[shape], onSelect: () => commands.addRoomAt(shape, at) })) },
        ...(["wall", "door", "window", "furniture", "stand", "north"] as const).map(item),
      ],
    },
    "separator",
  ];
}
