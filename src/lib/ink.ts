/*
 * Drawing on storyboard frames: marks in the color and width picked on the
 * frame's toolbar, instead of the looks script marks start with.
 */
import { newId } from "./ids";
import { shapeOutline } from "./shapeGeometry";
import type { Point } from "./geometry";
import type { LineMark, Project, ShapeMark } from "../model/types";
import type { Ink } from "../stores/sessionStore";

export const INK_COLORS = [
  { color: "#212121", label: "Black" },
  { color: "#757575", label: "Gray" },
  { color: "#D32F2F", label: "Red" },
  { color: "#1E63C4", label: "Blue" },
];

export const INK_WIDTHS: { label: string; widthPt: number; shade?: boolean }[] = [
  { label: "Fine", widthPt: 1.25 },
  { label: "Medium", widthPt: 2.5 },
  { label: "Thick", widthPt: 6 },
  { label: "Shade", widthPt: 18, shade: true },
];

/** The color mixed with a lot of white, for shading. */
export function shadeColor(color: string): string {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)?.slice(1) ?? ["99", "99", "99"];
  return `#${parts.map((part) => Math.round(255 - (255 - parseInt(part, 16)) * 0.28).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

const strokeOf = (ink: Ink, widthPt = ink.widthPt) => ({ pattern: "straight", widthPt });
/** Lines and boxes drawn while shading are of a usual width. */
const lineWidth = (ink: Ink) => (ink.shade ? 2.5 : ink.widthPt);

/** A shape as drawn with this ink. Shades lie behind everything drawn. */
export function inkShape(shape: ShapeMark, ink: Ink, freehand = false): ShapeMark {
  if (shape.shape === "highlight" || shape.plan) return shape;
  const { fill, outline: _outline, ...rest } = shape;
  const shade = freehand && !!ink.shade;
  return {
    ...rest,
    color: shade ? shadeColor(ink.color) : ink.color,
    stroke: strokeOf(ink, freehand ? ink.widthPt : lineWidth(ink)),
    ...(shape.shape === "stamp" && fill ? { fill } : {}),
    ...(shade ? { level: -1 } : {}),
  };
}

const NO_ENDING = { type: "none", sizePct: 100, filled: true };

/** A line, or an arrow pointing where it was dragged to. It says nothing. */
export function inkLine(project: Project, points: [Point, Point], ink: Ink, arrow: boolean): LineMark {
  return {
    id: newId(),
    kind: "line",
    page: 1,
    points,
    color: ink.color,
    stroke: strokeOf(ink, lineWidth(ink)),
    start: NO_ENDING,
    end: arrow ? { type: "arrow", sizePct: 100, filled: true } : NO_ENDING,
    caption: { ...project.settings.markDefaults.line.caption, show: false },
  };
}

/* ---------- camera moves drawn as a box ---------- */

export const isMoveBox = (shape: Pick<ShapeMark, "shape">): boolean => shape.shape === "push" || shape.shape === "pull";

const HEAD_PT = 9;

/**
 * The arrows between the corners of the frame and those of the box: toward the box
 * when the camera pushes in, out of it when it pulls out. Each with its arrowhead.
 */
export function moveArrows(shape: ShapeMark, page: { widthPt: number; heightPt: number }): { from: Point; to: Point; head: Point[] }[] {
  if (!isMoveBox(shape)) return [];
  const box = shapeOutline(shape)?.points ?? [];
  const corners = [
    { x: 0, y: 0 },
    { x: page.widthPt, y: 0 },
    { x: page.widthPt, y: page.heightPt },
    { x: 0, y: page.heightPt },
  ];
  const size = HEAD_PT + (shape.stroke?.widthPt ?? 2) * 1.5;
  return box.flatMap((inner, i) => {
    const corner = corners[i]!;
    const length = Math.hypot(inner.x - corner.x, inner.y - corner.y);
    if (length < size * 1.5) return [];
    const [from, to] = shape.shape === "push" ? [corner, inner] : [inner, corner];
    const [u, v] = [(to.x - from.x) / length, (to.y - from.y) / length];
    const back = { x: to.x - u * size, y: to.y - v * size };
    const half = size * 0.4;
    return [{ from, to: back, head: [to, { x: back.x - v * half, y: back.y + u * half }, { x: back.x + v * half, y: back.y - u * half }] }];
  });
}
