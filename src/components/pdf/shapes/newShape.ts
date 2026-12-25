/* What drawing a shape makes: the box a drag gives, straightened angles, and the shape itself. */
import { newId } from "../../../lib/ids";
import * as edits from "../../../model/edits";
import type { Project, ShapeMark } from "../../../model/types";

export type Pt = { x: number; y: number };
export type ShapeBox = { x: number; y: number; widthPt: number; heightPt: number };

const HIGHLIGHT_COLOR = "#FFE14D";

/** A new shape of the chosen kind, linked to the selected shot when there is one. */
export function newShape(project: Project, page: number, box: ShapeBox, kind: string, shotId?: string): ShapeMark {
  const d = project.settings.markDefaults.shape;
  const shape: ShapeMark = { id: newId(), kind: "shape", page, shape: kind, ...box, rotation: 0 };
  if (d.stroke) shape.stroke = { ...d.stroke };
  if (d.fill) shape.fill = { ...d.fill };
  if (d.outline) shape.outline = { ...d.outline };
  if (kind === "polygon") shape.sides = 6;
  if (kind === "star") {
    shape.points = 5;
    shape.innerDepthPct = 50;
  }
  if (kind === "stamp") {
    shape.stamp = "arrow";
    shape.fill = { opacityPct: 100 };
  }
  if (kind === "highlight") {
    shape.color = d.highlightColor ?? HIGHLIGHT_COLOR;
    // Full strength: the highlight layer multiplies, so the text shows through like a highlighter.
    shape.fill = { opacityPct: 100 };
  } else if (shotId && edits.findShot(project, shotId)) shape.shotId = shotId;
  else shape.color = project.settings.general.newShotColor;
  return shape;
}

/** The box between two points. `even` gives it equal sides, or `ratio` times as wide as it is high. */
export function boxFrom(a: Pt, b: Pt, even: boolean, ratio = 1): ShapeBox {
  let w = b.x - a.x;
  let h = b.y - a.y;
  if (even) {
    const side = Math.max(Math.abs(w) / ratio, Math.abs(h));
    w = Math.sign(w || 1) * side * ratio;
    h = Math.sign(h || 1) * side;
  }
  return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), widthPt: Math.abs(w), heightPt: Math.abs(h) };
}

/** Turns the way from `from` to `p` to the nearest of the angles `step` degrees apart. */
export function snapAngle(from: Pt, p: Pt, step: number): Pt {
  const len = Math.hypot(p.x - from.x, p.y - from.y);
  const angle = Math.round((Math.atan2(p.y - from.y, p.x - from.x) * 180) / Math.PI / step) * step * (Math.PI / 180);
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
}
