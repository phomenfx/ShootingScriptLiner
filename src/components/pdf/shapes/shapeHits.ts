/* What is at a point of the page, or in a box on it: shapes, images, and the names of floor plan items. */
import { hasLabel, planCaption } from "../../../lib/planDrawing";
import { stopAt } from "../../../lib/planItems";
import { hitsShape, shapeColor, shapeHandles, touchesShape } from "../../../lib/shapeGeometry";
import { measureViewerText, viewerFontShorthand } from "../../../lib/textBox";
import { levelOf, stackOrder } from "../../../model/stacking";
import type { ImageMark, ShapeMark } from "../../../model/types";
import type { Pt } from "./newShape";
import { isHighlight, type ShapePage } from "./useShapePage";

export type ShapeHits = ReturnType<typeof shapeHits>;

export function shapeHits({ project, shapes, images, imageBox, extras, clickPt }: Pick<ShapePage, "project" | "shapes" | "images" | "imageBox" | "extras" | "clickPt">) {
  /** Front to back. */
  const front = () => (stackOrder(shapes) as ShapeMark[]).reverse();
  /** The front shape or image at a page point, on one level or any. Highlights lie under everything, so they come last. */
  const topAt = (p: Pt, level?: number): ShapeMark | ImageMark | undefined => {
    const stack = stackOrder([...images, ...shapes.filter((s) => !isHighlight(s))]).reverse() as (ShapeMark | ImageMark)[];
    const hit = stack.find((m) => (level === undefined || levelOf(m) === level) && (m.kind === "image" ? hitsShape(imageBox(m), p, 0) : hitsShape(m, p, clickPt) || stopAt(m, p, 0) >= 0));
    return hit ?? (level === undefined ? (stackOrder(shapes.filter(isHighlight)).reverse() as ShapeMark[]).find((s) => hitsShape(s, p, clickPt)) : undefined);
  };

  /** Where the name or caption of a floor plan item is written. */
  const captionBox = (shape: ShapeMark) => {
    const part = planCaption(shape, shapeColor(project, shape), extras(shape));
    if (!part) return null;
    const w = measureViewerText(part.text, viewerFontShorthand(part.font!, part.sizePt, !!part.bold, !!part.italic));
    const h = part.sizePt * 1.2;
    return { x: part.at.x - w / 2, y: part.at.y - h / 2, w, h };
  };
  /** The item whose name or caption is at a page point. Small items on top of the words come first, and a name on its own furniture is the furniture. */
  const captionAt = (p: Pt, level?: number): ShapeMark | undefined => {
    const owner = front().find((shape) => {
      const box = (level === undefined || levelOf(shape) === level) && shape.plan && hasLabel(shape) && captionBox(shape);
      return box && p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
    });
    if (!owner) return undefined;
    const over = topAt(p);
    if (over?.id === owner.id) return owner.shape === "furniture" ? undefined : owner;
    return over && over.kind === "shape" && ["camera", "actor", "light", "stand"].includes(over.shape) ? undefined : owner;
  };

  return {
    front,
    topAt,
    captionBox,
    captionAt,
    /** Shapes whose box touches a box given in page points. */
    inBox: (a: Pt, b: Pt): string[] =>
      [...shapes, ...images.map(imageBox)]
        .filter((shape) => {
          const corners = shapeHandles(shape, 0).filter((h) => h.handle.kind === "resize").map((h) => h.at);
          const xs = corners.map((c) => c.x);
          const ys = corners.map((c) => c.y);
          return Math.min(...xs) <= b.x && Math.max(...xs) >= a.x && Math.min(...ys) <= b.y && Math.max(...ys) >= a.y;
        })
        .map((shape) => shape.id),
    /** The shapes drawn under a page point that the eraser may take: every one, but none locked. */
    erasableAt: (p: Pt): string[] => shapes.filter((shape) => !shape.locked && touchesShape(project, shape, p, clickPt)).map((shape) => shape.id),
  };
}
