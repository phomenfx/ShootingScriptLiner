/* A line drawn from one page of the script on to others: one piece on each page it crosses. */
import { marginInsetYNormalized } from "../lib/lineMarginContinuation";
import type { MarginContinuation, NormalizedPoint } from "../types/annotations";

/** A place on the script. `x` and `y` go from 0 to 1 on their page, and past that off it. */
export type Spot = { page: number } & NormalizedPoint;

export type LinePiece = { page: number; points: [NormalizedPoint, NormalizedPoint]; marginContinuation: MarginContinuation };

/** A piece shorter than this, as a part of the page, isn't worth a line. */
const LEAST = 0.005;

/** The end that is higher up in the script. */
export const topEnd = (a: Spot, b: Spot): Spot => (a.page < b.page || (a.page === b.page && a.y <= b.y) ? a : b);

/**
 * The pieces of a line between spots on two pages, from the top. Each runs
 * straight up or down: at the start's place on its own page, and at the end's on
 * the others. They stop short of the paper's edge, as a line dragged off a page
 * does, and read down the script whichever way the line was drawn.
 */
export function linePieces(start: Spot, end: Spot, heightPt: (page: number) => number): LinePiece[] {
  const top = topEnd(start, end);
  const bottom = top === start ? end : start;
  const pieces: LinePiece[] = [];
  for (let page = top.page; page <= bottom.page; page += 1) {
    const inset = marginInsetYNormalized(heightPt(page));
    const x = page === start.page ? start.x : end.x;
    const from = { x, y: page === top.page ? Math.max(0, top.y) : inset };
    const to = { x, y: page === bottom.page ? Math.min(1, bottom.y) : 1 - inset };
    if (to.y - from.y < LEAST) continue;
    pieces.push({ page, points: [from, to], marginContinuation: page === top.page ? "bottom" : "top" });
  }
  return pieces;
}
