import { coarsePointer } from "./touch";

export type Bounds = { left: number; top: number; right: number; bottom: number };

/** Room the bar needs until it was measured, including its move handle. */
// Touch screens use bigger buttons, so the bar is wider and taller there.
const ACTION_BAR_WIDTH = coarsePointer() ? 345 : 250;
const ACTION_BAR_HEIGHT = coarsePointer() ? 46 : 32;

/** Something on the page the bar should not lie on, and how much it matters. */
export type Obstacle = Bounds & { weight: number };

/** Places the action bar beside a mark: right, left, under or over it, in that order, where it covers the least. */
export function actionBarPosition(
  bounds: Bounds,
  pageWidth: number,
  pageHeight: number,
  barWidth = ACTION_BAR_WIDTH,
  barHeight = ACTION_BAR_HEIGHT,
  obstacles: Obstacle[] = []
): { left: number; top: number } {
  const beside = Math.max(4, Math.min(bounds.top, pageHeight - barHeight - 4));
  const along = Math.max(4, Math.min(bounds.left, pageWidth - barWidth - 4));
  // Over it is clear of the rotate handle, so the mark's handles stay free.
  const spots = [
    { left: bounds.right + 8, top: beside },
    { left: bounds.left - barWidth - 8, top: beside },
    { left: along, top: bounds.bottom + 12 },
    { left: along, top: bounds.top - barHeight - 34 },
  ].filter(({ left, top }) => left >= 4 && top >= 4 && left + barWidth <= pageWidth - 4 && top + barHeight <= pageHeight - 4);
  const covered = ({ left, top }: { left: number; top: number }) =>
    obstacles.reduce((sum, box) => (box.left < left + barWidth && box.right > left && box.top < top + barHeight && box.bottom > top ? sum + box.weight : sum), 0);
  let best = { left: along, top: beside };
  let least = Infinity;
  for (const spot of spots) {
    const cost = covered(spot);
    if (cost < least) [best, least] = [spot, cost];
  }
  return best;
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
