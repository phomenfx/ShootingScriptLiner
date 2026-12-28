/** The schedule: which day things are on. */
import type { Edit } from "../model/edits";
import { addDay, nextDay, sendToDay } from "../model/schedule";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { project } from "./shared";

/** Applies an edit to the schedule as one undo step. */
export function applySchedule(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

/** Puts shots, setups, scenes or time blocks on a day, on a new one, or on none. */
export function setDay(ids: string[], dayId: string | "new" | undefined): void {
  const day = dayId === "new" ? nextDay(project()) : undefined;
  applySchedule((p) => sendToDay(ids, day?.id ?? dayId)(day ? addDay(day)(p) : p));
}
