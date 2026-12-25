import { smoothSpan } from "../lib/strokeGeometry";

type Pt = { x: number; y: number };

/** A whole smoothed path, span by span: what the drawn curves are checked against. */
export function smoothPath(points: Pt[], closed: boolean): Pt[] {
  const spans = closed ? points.length : points.length - 1;
  return Array.from({ length: spans }, (_, i) => smoothSpan(points, i, closed).slice(i === 0 ? 0 : 1)).flat();
}
