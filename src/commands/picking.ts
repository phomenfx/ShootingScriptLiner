/** Picking rows in the lists and tables. */
import { pickedAfter, type PickKeys } from "../lib/picking";
import { session } from "./shared";

/** The row clicked last, where the next run starts. */
let pickedFrom: string | null = null;

type Listed = "shot" | "frame";

export const pickedIn = (kind: Listed): string[] => {
  const { selection } = session();
  return selection?.kind === kind ? selection.ids : [];
};

/** Makes a row that is picked already the one the next run starts at. */
export const pickFrom = (id: string): void => void (pickedFrom = id);

/** Picks a row, or with Shift or Ctrl held, several. `order` is the list as it is shown. */
export function pick(kind: Listed, row: string | string[], order: string[], keys?: PickKeys, now = pickedIn(kind)): void {
  const ids = [row].flat();
  // Something picked elsewhere since is where a run starts instead.
  const from = pickedFrom && now.includes(pickedFrom) ? pickedFrom : (now.at(-1) ?? null);
  pickedFrom = keys?.shift && from ? from : ids[0]!;
  if (keys) session().selectMany(kind, pickedAfter(order, now, ids, keys, from));
  else session().select(kind, ids[0]!);
}
