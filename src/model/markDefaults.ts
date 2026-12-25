/*
 * "Set as default": a line, note or shape's style becomes the style new marks
 * of that kind start with.
 */
import { withLook } from "./edits";
import type { Mark, PlanDefaults, ProjectSettings, ShapeMark, TextStyle } from "./types";

const textStyleOf = (style: TextStyle): TextStyle => ({
  font: style.font,
  sizePt: style.sizePt,
  bold: style.bold,
  italic: style.italic,
  underline: style.underline,
  align: style.align,
});

/** How a floor plan item looks, without what is usual. */
function planStyleOf({ color, stroke, fill, outline, plan = {} }: ShapeMark): PlanDefaults {
  const { textColor, textStyle, coneOpacityPct, noFill, sides } = plan;
  return structuredClone(Object.fromEntries(Object.entries({ color, stroke, fill, outline, textColor, textStyle, coneOpacityPct, noFill, sides }).filter(([, value]) => value !== undefined)));
}

/** A new floor plan item in the style picked for its kind. */
export function inUsualStyle(settings: ProjectSettings, item: ShapeMark): ShapeMark {
  const usual = settings.markDefaults.plan?.[item.shape];
  if (!usual) return item;
  const { color, noFill, sides, ...look } = structuredClone(usual);
  const made = withLook(item, look);
  return { ...made, ...(color ? { color } : {}), plan: { ...made.plan, ...(noFill ? { noFill } : {}), ...(sides ? { sides } : {}) } };
}

/** Settings with the mark's style as the default for its kind. Images have no style, so nothing changes. */
export function markAsDefaults(settings: ProjectSettings, mark: Mark): ProjectSettings {
  const d = settings.markDefaults;
  if (mark.kind === "line") {
    const style = textStyleOf(mark.caption);
    const line = { ...d.line, stroke: { ...mark.stroke }, start: { ...mark.start }, end: { ...mark.end }, caption: style };
    if (mark.outline) line.outline = { ...mark.outline };
    else delete line.outline;
    if (mark.caption.outline) line.captionOutline = { ...mark.caption.outline };
    else delete line.captionOutline;
    // Captions and notes share one text style.
    return { ...settings, markDefaults: { ...d, line, text: { ...d.text, style } } };
  }
  if (mark.kind === "text") {
    const style = textStyleOf(mark.style);
    const text = { ...d.text, color: mark.color ?? d.text.color, style };
    if (mark.outline) text.outline = { ...mark.outline };
    else delete text.outline;
    return { ...settings, markDefaults: { ...d, text, line: { ...d.line, caption: style } } };
  }
  if (mark.kind === "shape") {
    if (mark.plan) return { ...settings, markDefaults: { ...d, plan: { ...d.plan, [mark.shape]: planStyleOf(mark) } } };
    // A highlight only sets the highlight color; the other shapes share one style.
    if (mark.shape === "highlight") {
      return { ...settings, markDefaults: { ...d, shape: { ...d.shape, highlightColor: mark.color ?? d.shape.highlightColor } } };
    }
    const shape = { ...d.shape };
    // Pen and polygon are their own tools, so they leave the Shape tool's shape alone.
    if (mark.shape !== "path") shape.shape = mark.shape;
    if (mark.stroke) shape.stroke = { ...mark.stroke };
    if (mark.fill) shape.fill = { opacityPct: mark.fill.opacityPct };
    else delete shape.fill;
    if (mark.outline) shape.outline = { ...mark.outline };
    else delete shape.outline;
    return { ...settings, markDefaults: { ...d, shape } };
  }
  return settings;
}
