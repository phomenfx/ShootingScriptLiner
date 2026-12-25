/*
 * Box shapes in PDF points (top-left origin, y down), shared by the page and
 * the PDF export so both draw the same thing.
 */
import type { PathPoint, Project, ShapeMark } from "../model/types";
import type { Point } from "./geometry";
import { drawnPath, movePoint, type PathLine } from "./pathPoints";
import { polylineStrands, segmentStrands, type PatternTune, type StrokeStrand } from "./strokeGeometry";

/** Shapes offered by the Shape tool. Older files may still hold a "bracket", which keeps drawing. */
export const SHAPE_KINDS = ["rectangle", "ellipse", "highlight", "polygon", "star", "stamp"] as const;
/** Shapes whose outline closes and can be filled. A pen path fills when it is closed. */
const FILLABLE_SHAPES = ["rectangle", "ellipse", "highlight", "polygon", "star"];

export function isFillable(shape: ShapeMark): boolean {
  return FILLABLE_SHAPES.includes(shape.shape) || (shape.shape === "path" && !!shape.path?.closed);
}
/** Smallest box a drawn shape may have, in points. */
export const MIN_SHAPE_PT = 4;

const ELLIPSE_STEPS = 72;

export type ShapeOutline = {
  /** Page points after rotation. */
  points: Point[];
  closed: boolean;
  /** A curve (ellipse): stroked as one continuous path, not edge by edge. */
  curved?: boolean;
  /** Pen paths: the pieces between sharp points, each stroked as one. */
  runs?: Point[][];
};

export function shapeCenter(shape: Pick<ShapeMark, "x" | "y" | "widthPt" | "heightPt">): Point {
  return { x: shape.x + shape.widthPt / 2, y: shape.y + shape.heightPt / 2 };
}

/** Turns a point given relative to the box center (before rotation) into a page point. */
export function rotateAround(center: Point, local: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: center.x + local.x * cos - local.y * sin, y: center.y + local.x * sin + local.y * cos };
}

/** The inverse: a page point as seen from the box center before rotation. */
export function toLocal(center: Point, page: Point, degrees: number): Point {
  const r = (-degrees * Math.PI) / 180;
  const dx = page.x - center.x;
  const dy = page.y - center.y;
  return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
}

/** The outline of a shape, or null for stamps (drawn from the ending geometry instead). */
export function shapeOutline(shape: ShapeMark): ShapeOutline | null {
  const w = shape.widthPt / 2;
  const h = shape.heightPt / 2;
  let local: Point[];
  let closed = true;
  let curved = false;
  let runs: Point[][] | undefined;
  switch (shape.shape) {
    case "ellipse":
      local = Array.from({ length: ELLIPSE_STEPS }, (_, i) => {
        const a = (i / ELLIPSE_STEPS) * Math.PI * 2;
        return { x: Math.cos(a) * w, y: Math.sin(a) * h };
      });
      curved = true;
      break;
    case "polygon": {
      const sides = Math.max(3, Math.min(64, Math.round(shape.sides ?? 6)));
      local = Array.from({ length: sides }, (_, i) => {
        const a = -Math.PI / 2 + (i / sides) * Math.PI * 2;
        return { x: Math.cos(a) * w, y: Math.sin(a) * h };
      });
      break;
    }
    case "star": {
      const tips = Math.max(3, Math.min(64, Math.round(shape.points ?? 5)));
      const inner = 1 - Math.max(0, Math.min(95, shape.innerDepthPct ?? 50)) / 100;
      local = Array.from({ length: tips * 2 }, (_, i) => {
        const a = -Math.PI / 2 + (i / (tips * 2)) * Math.PI * 2;
        const k = i % 2 === 0 ? 1 : inner;
        return { x: Math.cos(a) * w * k, y: Math.sin(a) * h * k };
      });
      break;
    }
    case "bracket":
      // An open square bracket: arms along the top and bottom, a bar down the left side.
      local = [
        { x: w, y: -h },
        { x: -w, y: -h },
        { x: -w, y: h },
        { x: w, y: h },
      ];
      closed = false;
      break;
    case "stamp":
      return null;
    case "path": {
      const path = shape.path;
      if (!path || path.points.length < 2) return null;
      const line = { ...path, points: path.points.map((p) => mapPathPoint(p, (q) => ({ x: (q.x - 0.5) * shape.widthPt, y: (q.y - 0.5) * shape.heightPt }))) };
      const drawn = drawnPath(line);
      local = drawn.points;
      closed = path.closed && path.points.length >= 3;
      runs = drawn.runs;
      break;
    }
    default:
      local = [
        { x: -w, y: -h },
        { x: w, y: -h },
        { x: w, y: h },
        { x: -w, y: h },
      ];
  }
  const center = shapeCenter(shape);
  const place = (p: Point) => rotateAround(center, p, shape.rotation);
  return { points: local.map(place), closed, curved, ...(runs ? { runs: runs.map((run) => run.map(place)) } : {}) };
}

/** The stroke of an outline: a curve as one path, so patterns run smoothly round it; corners edge by edge. */
export function outlineStrands(outline: ShapeOutline, stroke: { pattern: string; widthPt: number } & PatternTune): StrokeStrand[] {
  if (outline.runs) {
    return outline.runs.flatMap((run) =>
      run.length === 2 ? segmentStrands(run[0]!, run[1]!, stroke.pattern, stroke.widthPt, stroke) : polylineStrands(run, stroke.pattern, stroke.widthPt, stroke)
    );
  }
  if (outline.curved) {
    const path = outline.closed ? [...outline.points, outline.points[0]!] : outline.points;
    return polylineStrands(path, stroke.pattern, stroke.widthPt, stroke);
  }
  return outlineEdges(outline).flatMap(([a, b]) => segmentStrands(a, b, stroke.pattern, stroke.widthPt, stroke));
}

/** The edges to stroke, each from one outline point to the next. */
function outlineEdges(outline: ShapeOutline): [Point, Point][] {
  const pts = outline.points;
  const count = outline.closed ? pts.length : pts.length - 1;
  return Array.from({ length: count }, (_, i) => [pts[i]!, pts[(i + 1) % pts.length]!]);
}

/** A shape is drawn unless its shot or that shot's scene is hidden. */
export function isShapeShown(project: Project, shape: ShapeMark): boolean {
  if (!shape.shotId) return true;
  for (const scene of project.scenes) {
    const shot = scene.shots.find((s) => s.id === shape.shotId);
    if (shot) return shot.visible && scene.visible;
  }
  return true;
}

export function shapeColor(project: Project, shape: ShapeMark): string {
  if (shape.color) return shape.color;
  const shot = shape.shotId ? project.scenes.flatMap((scene) => scene.shots).find((s) => s.id === shape.shotId) : undefined;
  return shot?.color ?? project.settings.general.newShotColor;
}

/** Whether the shape draws a stroke. A highlight is fill only. */
export function shapeHasStroke(shape: ShapeMark): boolean {
  return shape.shape !== "highlight" && !!shape.stroke && shape.stroke.widthPt > 0;
}

/** The fill to draw, or null. A highlight always fills. */
export function shapeFill(project: Project, shape: ShapeMark): { color: string; opacity: number } | null {
  if (!isFillable(shape)) return null;
  const fill = shape.fill ?? (shape.shape === "highlight" ? { opacityPct: 100 } : undefined);
  if (!fill) return null;
  return { color: fill.color ?? shapeColor(project, shape), opacity: Math.max(0, Math.min(100, fill.opacityPct)) / 100 };
}

/**
 * The halo drawn under a shape: every stroke again, in the outline color and
 * wider by the outline width on each side. Highlights have none.
 */
export function shapeHalo(shape: ShapeMark): { color: string; widthPt: number } | null {
  if (!shape.outline || shape.shape === "highlight" || shape.outline.widthPt <= 0) return null;
  return shape.outline;
}

/** What a filled stamp is filled with: the color of its lines unless it has its own. */
export const stampFill = (project: Project, shape: ShapeMark): { color: string; opacity: number } => ({
  color: shape.fill?.color ?? shapeColor(project, shape),
  opacity: Math.max(0, Math.min(100, shape.fill?.opacityPct ?? 100)) / 100,
});

/** Ending size that fills a stamp's box. */
export function stampScalePercent(shape: ShapeMark): number {
  return (Math.min(shape.widthPt, shape.heightPt) / 8) * 100 * 0.9;
}

/**
 * Where a stamp's ending tip goes so the figure sits in the middle of the box.
 * Endings are drawn with the tip at the origin and the figure behind it.
 */
export function stampTip(shape: ShapeMark): Point {
  const s = Math.min(shape.widthPt, shape.heightPt) * 0.9;
  const back: Record<string, number> = { arrow: 0.5, doubleArrow: 0.8, bracket: 0.2, arrowReversed: -0.5 };
  const shift = (back[shape.stamp ?? "arrow"] ?? 0) * s;
  const r = (shape.rotation * Math.PI) / 180;
  const c = shapeCenter(shape);
  return { x: c.x + Math.cos(r) * shift, y: c.y + Math.sin(r) * shift };
}

/** Whether a page point is on the shape: inside its box, allowing a margin. */
export function hitsShape(shape: ShapeMark, page: Point, marginPt: number): boolean {
  const local = toLocal(shapeCenter(shape), page, shape.rotation);
  return Math.abs(local.x) <= shape.widthPt / 2 + marginPt && Math.abs(local.y) <= shape.heightPt / 2 + marginPt;
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function insideOutline(points: Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = [points[i]!, points[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Whether a page point is on what the shape draws: its stroke, or its fill. The empty middle of an outline doesn't count. */
export function touchesShape(project: Project, shape: ShapeMark, page: Point, marginPt: number): boolean {
  const outline = shapeOutline(shape);
  if (!outline || shape.plan) return hitsShape(shape, page, marginPt);
  if (outline.closed && shapeFill(project, shape) && insideOutline(outline.points, page)) return true;
  const reach = marginPt + (shape.stroke?.widthPt ?? 0) / 2;
  return outlineEdges(outline).some(([a, b]) => distanceToSegment(page, a, b) <= reach);
}

export type ShapeHandle =
  | { kind: "resize"; sx: -1 | 0 | 1; sy: -1 | 0 | 1 }
  | { kind: "rotate" };

/** Handle spots in page points: eight resize handles and one rotate handle above the top edge. */
export function shapeHandles(shape: ShapeMark, rotateGapPt: number): { handle: ShapeHandle; at: Point }[] {
  const center = shapeCenter(shape);
  const w = shape.widthPt / 2;
  const h = shape.heightPt / 2;
  const out: { handle: ShapeHandle; at: Point }[] = [];
  for (const sy of [-1, 0, 1] as const) {
    for (const sx of [-1, 0, 1] as const) {
      if (sx === 0 && sy === 0) continue;
      out.push({ handle: { kind: "resize", sx, sy }, at: rotateAround(center, { x: sx * w, y: sy * h }, shape.rotation) });
    }
  }
  out.push({ handle: { kind: "rotate" }, at: rotateAround(center, { x: 0, y: -h - rotateGapPt }, shape.rotation) });
  return out;
}

/**
 * The shape after dragging a resize handle to `page`. The opposite side stays put.
 * With `keepRatio` the box keeps its proportions.
 */
export function resizeShape(origin: ShapeMark, handle: { sx: -1 | 0 | 1; sy: -1 | 0 | 1 }, page: Point, keepRatio: boolean): ShapeMark {
  const center = shapeCenter(origin);
  const w = origin.widthPt / 2;
  const h = origin.heightPt / 2;
  const local = toLocal(center, page, origin.rotation);
  // The fixed corner or edge, opposite the handle.
  const fixed = { x: -handle.sx * w, y: -handle.sy * h };
  let width = handle.sx === 0 ? origin.widthPt : Math.max(MIN_SHAPE_PT, (local.x - fixed.x) * handle.sx);
  let height = handle.sy === 0 ? origin.heightPt : Math.max(MIN_SHAPE_PT, (local.y - fixed.y) * handle.sy);
  if (keepRatio && handle.sx !== 0 && handle.sy !== 0) {
    const k = Math.max(width / origin.widthPt, height / origin.heightPt);
    width = origin.widthPt * k;
    height = origin.heightPt * k;
  }
  // New center in local coordinates, then back to the page.
  const localCenter = {
    x: handle.sx === 0 ? 0 : fixed.x + (handle.sx * width) / 2,
    y: handle.sy === 0 ? 0 : fixed.y + (handle.sy * height) / 2,
  };
  const c = rotateAround(center, localCenter, origin.rotation);
  return { ...origin, x: c.x - width / 2, y: c.y - height / 2, widthPt: width, heightPt: height };
}

/** The rotation that points the top of the shape at `page`, snapped to `snapDegrees` when given. */
export function rotationToward(shape: ShapeMark, page: Point, snapDegrees?: number): number {
  const c = shapeCenter(shape);
  let degrees = (Math.atan2(page.y - c.y, page.x - c.x) * 180) / Math.PI + 90;
  if (snapDegrees && snapDegrees > 0) degrees = Math.round(degrees / snapDegrees) * snapDegrees;
  return ((degrees % 360) + 360) % 360;
}

/* ---------- the points of Pen paths ---------- */

/** Paths with more points than this (long strokes from older versions) show no point handles. */
export const MAX_CORNER_HANDLES = 40;

function mapPathPoint(point: PathPoint, map: (p: Point) => Point): PathPoint {
  const next: PathPoint = { ...point, ...map(point) };
  if (point.in) next.in = map(point.in);
  if (point.out) next.out = map(point.out);
  return next;
}

/** A shape's path in page points, ready for the edits in lib/pathPoints.ts. */
export function pagePath(shape: ShapeMark): PathLine {
  if (!shape.path) return { points: [], closed: false };
  const center = shapeCenter(shape);
  const place = (p: Point) => rotateAround(center, { x: (p.x - 0.5) * shape.widthPt, y: (p.y - 0.5) * shape.heightPt }, shape.rotation);
  return { ...shape.path, points: shape.path.points.map((p) => mapPathPoint(p, place)) };
}

/** The shape drawing this page path, its box fitted around the whole curve. Rotation stays. */
export function withPagePath(shape: ShapeMark, line: PathLine): ShapeMark {
  const center = shapeCenter(shape);
  const local = { ...line, points: line.points.map((p) => mapPathPoint(p, (q) => toLocal(center, q, shape.rotation))) };
  const drawn = drawnPath(local).points;
  const xs = drawn.map((p) => p.x);
  const ys = drawn.map((p) => p.y);
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const w = Math.max(MIN_SHAPE_PT, Math.max(...xs) - Math.min(...xs));
  const h = Math.max(MIN_SHAPE_PT, Math.max(...ys) - Math.min(...ys));
  const at = rotateAround(center, mid, shape.rotation);
  const path = { ...local, points: local.points.map((p) => mapPathPoint(p, (q) => ({ x: (q.x - mid.x) / w + 0.5, y: (q.y - mid.y) / h + 0.5 }))) };
  return { ...shape, x: at.x - w / 2, y: at.y - h / 2, widthPt: w, heightPt: h, path };
}

/** The shape with one point moved to a spot on the page. */
export function moveCorner(shape: ShapeMark, index: number, page: Point): ShapeMark {
  return shape.path ? withPagePath(shape, movePoint(pagePath(shape), index, page)) : shape;
}
