/** The schedule: days, time blocks, and which day things are on. */
import type { Edit } from "../model/edits";
import { addBlock, addDay, addLunch as withLunch, createBlock, dayName, deleteDay, everyTime, isBlock, itemId, nextDay, placeOf, rowOf, sceneItems, sendOnlyTo, sendToDay, setupItems, takeOffDays, targetOf } from "../model/schedule";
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

type DayChoice = string | "new" | undefined;

/** Applies an edit with a day, which may be one to add. */
function withDay(dayId: DayChoice, edit: (dayId: string | undefined) => Edit): void {
  const day = dayId === "new" ? nextDay(project()) : undefined;
  applySchedule((p) => edit(day?.id ?? dayId)(day ? addDay(day)(p) : p));
}

/** Moves items to a day, to a new one, or to none. */
export const setDay = (ids: string[], dayId: DayChoice, asScene = false): void => withDay(dayId, (id) => sendToDay(ids, id, asScene));

/** Puts shots, setups or a scene on one day, a new one, or none, from everywhere they are. */
export const setOnlyDay = (ids: string[], dayId: DayChoice, asScene = false): void => withDay(dayId, (id) => sendOnlyTo(ids, id, asScene));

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

/** Adds the project's usual lunch to a day, at its usual time. */
export const addLunch = (dayId: string): void => applySchedule(withLunch(dayId));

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
  const p = project();
  const gone = ids.flatMap((id) => {
    const place = placeOf(p, id);
    return place ? [targetOf(place.day.items[place.index]!)] : [];
  });
  applySchedule(takeOffDays(ids));
  const { selection, dayRow } = session();
  // What is still on another day isn't picked there next, where a second Delete would take it off too.
  const isElsewhere = !!dayRow && everyTime(project(), gone).length > 0;
  if (isElsewhere || (selection?.kind === "block" && ids.includes(selection.ids[0]!))) session().clearSelection();
}

/** What goes along when some items are dragged: with one of several picked shots, all of them. `listed` ones come from the Outliner. */
export function draggedWith(ids: string[], listed = false): string[] {
  const p = project();
  const { selection } = session();
  const shots = selection?.kind === "shot" && selection.ids.length > 1 ? selection.ids : [];
  const own = ids.map((id) => {
    const place = listed ? undefined : placeOf(p, id);
    return place ? targetOf(place.day.items[place.index]!) : id;
  });
  if (shots.length <= own.length || !own.every((id) => shots.includes(id))) return ids;
  return listed ? p.scenes.flatMap((scene) => scene.shots.map((shot) => shot.id)).filter((id) => shots.includes(id)) : selectedItems();
}

/** What stands on the schedule for what is selected: the row that was clicked, or everywhere it is. */
export function selectedItems(): string[] {
  const p = project();
  const { selection, dayRow } = session();
  const row = rowOf(p, dayRow);
  if (selection && row) return row.items.map(itemId);
  const ids = (selection?.ids ?? []).flatMap((id) => {
    if (selection!.kind === "shot" || selection!.kind === "block") return [id];
    const scene = selection!.kind === "scene" ? p.scenes.find((one) => one.id === id) : undefined;
    const setup = selection!.kind === "setup" ? findSetup(p, id) : undefined;
    return scene ? sceneItems(scene) : setup ? setupItems(setup.scene, setup.setup) : [];
  });
  // Several come in the order they are shot, not the one they were picked in.
  const items = new Set(everyTime(p, ids));
  return (p.days ?? []).flatMap((day) => day.items.map(itemId)).filter((id) => items.has(id));
}
