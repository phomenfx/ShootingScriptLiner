/** What is held down during a click on a row. */
export type PickKeys = { shift: boolean; toggle: boolean };

/** Shift and Ctrl, or Cmd, of a click. Undefined for a plain one. */
export const pickKeys = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): PickKeys | undefined =>
  e.shiftKey || e.ctrlKey || e.metaKey ? { shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey } : undefined;

/**
 * What is picked in a list after a click on a row with Shift or Ctrl held.
 * Shift takes everything from `from` to this one, and Ctrl adds or takes away
 * one. A row can stand for several, as a setup does for its shots.
 */
export function pickedAfter(order: string[], now: string[], row: string[], keys: PickKeys, from: string | null): string[] {
  const start = keys.shift && from ? order.indexOf(from) : -1;
  if (start >= 0) {
    const places = [start, ...row.map((id) => order.indexOf(id)).filter((at) => at >= 0)];
    const run = order.slice(Math.min(...places), Math.max(...places) + 1);
    return [...new Set(keys.toggle ? [...now, ...run] : run)];
  }
  if (!keys.toggle) return row;
  return row.every((id) => now.includes(id)) ? now.filter((id) => !row.includes(id)) : [...new Set([...now, ...row])];
}
