/* Which line, caption or note is at a point of the page, or in a box on it. Shapes are looked up by their own part. */
import { normalizedToPx } from "../../lib/coords";
import { distanceToSegment } from "../../lib/shapeGeometry";
import { smoothSpan } from "../../lib/strokeGeometry";
import { pointInFrame, type TextFrame } from "../../lib/textBox";
import type { LineAnnotation, NormalizedPoint } from "../../types/annotations";

type Px = { x: number; y: number };

export type OnPage = {
  /** Back to front. */
  lines: LineAnnotation[];
  labels: { line: { id: string }; frame: TextFrame }[];
  notes: { text: { id: string }; frame: TextFrame }[];
  /** The page in pixels. */
  width: number;
  height: number;
  /** How far from a line still hits it, in pixels. */
  reachPx: number;
  isSmooth: (lineId: string) => boolean;
  levelOf: (id: string) => number;
};

const last = <T>(list: T[], is: (item: T) => boolean): T | undefined => [...list].reverse().find(is);

export function pageHits({ lines, labels, notes, width, height, reachPx, isSmooth, levelOf }: OnPage) {
  /** Which segment of a line a point is on, or null. */
  const segmentUnder = (line: LineAnnotation, p: NormalizedPoint): number | null => {
    const reach = reachPx / Math.max(width, height);
    // A smooth line is hit along its curve, not the straight chord.
    const smooth = isSmooth(line.id) && line.points.length > 2;
    for (let index = 0; index < line.points.length - 1; index += 1) {
      const way = smooth ? smoothSpan(line.points, index, false) : line.points.slice(index, index + 2);
      if (way.some((to, i) => i > 0 && distanceToSegment(p, way[i - 1]!, to) < reach)) return index;
    }
    return null;
  };

  /** The front line at a point, on one level or any, and which of its segments. */
  const segmentAt = (p: NormalizedPoint, level?: number): { line: LineAnnotation; index: number } | null => {
    for (const line of [...lines].reverse()) {
      if (level !== undefined && levelOf(line.id) !== level) continue;
      const index = segmentUnder(line, p);
      if (index !== null) return { line, index };
    }
    return null;
  };

  return {
    segmentUnder,
    segmentAt,
    /** The mark at a point of one level: notes first, then captions, `hitId` (what the browser says is there) and lines. */
    markOn: (level: number, p: NormalizedPoint, px: Px, hitId?: string | null): string | undefined =>
      last(notes, (note) => levelOf(note.text.id) === level && pointInFrame(px.x, px.y, note.frame))?.text.id ??
      last(labels, (label) => levelOf(label.line.id) === level && pointInFrame(px.x, px.y, label.frame))?.line.id ??
      (hitId && levelOf(hitId) === level ? hitId : undefined) ??
      segmentAt(p, level)?.line.id,
    /** Whether a note or a caption is at a point. */
    isOnText: (px: Px): boolean => [...notes, ...labels].some(({ frame }) => pointInFrame(px.x, px.y, frame)),
    /** Lines (or their captions) and notes that touch a box, in pixels. */
    inBox: (box: { left: number; top: number; right: number; bottom: number }): string[] => {
      const touches = (left: number, top: number, right: number, bottom: number) => left <= box.right && right >= box.left && top <= box.bottom && bottom >= box.top;
      const frameTouches = (f: TextFrame) => touches(f.left, f.top, f.left + f.width, f.top + f.height);
      const lineTouches = (line: LineAnnotation) => {
        const points = line.points.map((point) => normalizedToPx(point, width, height));
        const [xs, ys] = [points.map((q) => q.x), points.map((q) => q.y)];
        return touches(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
      };
      return [
        ...new Set([
          ...lines.filter(lineTouches).map((line) => line.id),
          ...labels.filter((label) => frameTouches(label.frame)).map((label) => label.line.id),
          ...notes.filter((note) => frameTouches(note.frame)).map((note) => note.text.id),
        ]),
      ];
    },
  };
}
