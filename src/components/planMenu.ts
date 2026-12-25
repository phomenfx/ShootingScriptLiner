import * as commands from "../commands";
import type { Mark } from "../model/types";
import { useProjectStore } from "../stores/projectStore";

/** What can be done to what is picked on a floor plan, shared by every menu that offers it. Empty anywhere else. */
export function planActions(marks: Mark[]): { label: string; hint?: string; onSelect: () => void }[] {
  const setup = commands.planSetup();
  if (!setup || marks.length === 0) return [];
  const one = marks.length === 1 && marks[0]!.kind === "shape" ? marks[0]! : undefined;
  const sharing = commands.sharingOf(useProjectStore.getState().project, setup, marks);
  return [
    ...(one?.shape === "camera" ? [{ label: "New shot from this camera", hint: "Adds it to this setup and the shot list.", onSelect: () => commands.newShotFromCamera(one.id) }] : []),
    ...(one?.shape === "actor" ? [{ label: "Add next position", onSelect: () => commands.addStop(one.id) }] : []),
    ...(one?.shape === "actor" && one.plan?.stops?.length ? [{ label: "Remove last position", onSelect: () => commands.removeStop(one.id) }] : []),
    ...(one?.shape === "axis" ? [{ label: "Flip to the other side", onSelect: () => commands.flipItem(one.id) }] : []),
    ...(one?.shape === "door" ? [{ label: "Open to the other side", onSelect: () => commands.flipItem(one.id) }] : []),
    ...(sharing ? commands.sharingActions(sharing).map(({ label, hint, run }) => ({ label, hint, onSelect: run })) : []),
  ];
}
