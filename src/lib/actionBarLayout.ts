import { coarsePointer } from "./touch";

export type Bounds = { left: number; top: number; right: number; bottom: number };

/** Room the bar needs until it was measured, including its move handle. */
// Touch screens use bigger buttons, so the bar is wider and taller there.
const ACTION_BAR_WIDTH = coarsePointer() ? 345 : 250;
const ACTION_BAR_HEIGHT = coarsePointer() ? 46 : 32;

/** Places the action bar beside a mark: right, else left, else under or over it. */
export function actionBarPosition(
  bounds: Bounds,
  pageWidth: number,
  pageHeight: number,
  barWidth = ACTION_BAR_WIDTH,
  barHeight = ACTION_BAR_HEIGHT
): { left: number; top: number } {
  let left = bounds.right + 8;
  let top = bounds.top;
  if (left + barWidth > pageWidth - 4) left = bounds.left - barWidth - 8;
  if (left < 4) {
    // No room beside a wide mark: go under it, or over it (clear of the rotate handle), so its handles stay free.
    left = Math.max(4, Math.min(bounds.left, pageWidth - barWidth - 4));
    const under = bounds.bottom + 12;
    const over = bounds.top - barHeight - 34;
    if (under + barHeight <= pageHeight - 4) top = under;
    else if (over >= 4) top = over;
  }
  if (top + barHeight > pageHeight - 4) top = Math.max(4, pageHeight - barHeight - 4);
  if (top < 4) top = 4;
  return { left, top };
}

/** Automatic spot plus the amount the user dragged the bar, kept on the page. */
export function shiftActionBar(
  anchor: { left: number; top: number },
  offset: { x: number; y: number },
  pageWidth: number,
  pageHeight: number,
  barWidth = ACTION_BAR_WIDTH,
  barHeight = ACTION_BAR_HEIGHT
): { left: number; top: number } {
  const maxLeft = Math.max(4, pageWidth - barWidth - 4);
  const maxTop = Math.max(4, pageHeight - barHeight - 4);
  return {
    left: Math.min(maxLeft, Math.max(4, anchor.left + offset.x)),
    top: Math.min(maxTop, Math.max(4, anchor.top + offset.y)),
  };
}
