/** The schedule: days, time blocks, and which day things are on. */
import type { Edit } from "../model/edits";
import { addBlock, addDay, createBlock, dayName, deleteDay, isBlock, itemId, nextDay, placeOf, rowOf, sceneItems, sendToDay, setupItems, takeOffDays } from "../model/schedule";
import { newId } from "../lib/ids";
import { findSetup } from "../model/setups";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { confirm, project, session } from "./shared";

/** Applies an edit to the schedule as one undo step. */
export function applySchedule(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

/** Puts shots, setups, time blocks or a scene on a day, on a new one, or on none. */
export function setDay(ids: string[], dayId: string | "new" | undefined, asScene = false): void {
  const day = dayId === "new" ? nextDay(project()) : undefined;
  applySchedule((p) => sendToDay(ids, day?.id ?? dayId, asScene)(day ? addDay(day)(p) : p));
}

export function newDay(): void {
  const day = nextDay(project());
  applySchedule(addDay(day));
  session().select("day", day.id);
}

/** Removes a day, asking first when something is on it. */
export async function removeDay(dayId: string): Promise<void> {
  const p = project();
  const day = p.days?.find((one) => one.id === dayId);
  if (!day) return;
  if (day.items.length > 0 && usePrefsStore.getState().confirmDeletes) {
    const stays = day.items.some((item) => !isBlock(item)) ? " What is shot on it stays in the project, on no day." : "";
    if (!(await confirm(`Delete ${dayName(p, day)}?${stays}`, "Delete", true))) return;
  }
  applySchedule(deleteDay(dayId));
  if (session().selection?.kind === "day") session().clearSelection();
}

/** Adds a time block to a day, before an item or at the end. Returns its id. */
export function newBlock(dayId: string, before?: string): string {
  const block = createBlock();
  applySchedule(addBlock(dayId, block, before));
  session().select("block", block.id);
  return block.id;
}

/** Copies a time block to right after it. */
export function copyBlock(id: string): void {
  const place = placeOf(project(), id);
  const block = place?.day.items[place.index];
  if (!place || !block || !isBlock(block)) return;
  const copy = { ...block, id: newId() };
  const next = place.day.items[place.index + 1];
  applySchedule(addBlock(place.day.id, copy, next && itemId(next)));
  session().select("block", copy.id);
}

/** Takes items off their days. A time block goes away; everything else stays in the project. */
export function takeOff(ids: string[]): void {
  applySchedule(takeOffDays(ids));
  const { selection } = session();
  if (selection?.kind === "block" && ids.includes(selection.ids[0]!)) session().clearSelection();
}

/** What stands on the schedule for what is selected: the row that was clicked, or all of a setup or scene. */
export function selectedItems(): string[] {
  const p = project();
  const { selection, dayRow } = session();
  const row = rowOf(p, dayRow);
  if (selection && row) return row.items.map(itemId);
  return (selection?.ids ?? []).flatMap((id) => {
    if (selection!.kind === "shot" || selection!.kind === "block") return [id];
    const scene = selection!.kind === "scene" ? p.scenes.find((one) => one.id === id) : undefined;
    const setup = selection!.kind === "setup" ? findSetup(p, id) : undefined;
    return scene ? sceneItems(scene) : setup ? setupItems(setup.scene, setup.setup) : [];
  });
}
