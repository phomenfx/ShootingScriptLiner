/** Where marks sit on the page, in points: used to line them up and to place the action bar. */
import { legacyText, toLegacyProject } from "../legacy/legacyView";
import type { Box } from "../model/arrange";
import type { ImageMark, Mark, Point, Project } from "../model/types";
import type { Project as LegacyProject } from "../types/project";
import { annotationsForPage, getTextDisplayText, getTextLabelBold, isAnnotationVisible, isTextShown, textAnnotationsForPage } from "./annotationUtils";
import { isShapeShown, shapeOutline } from "./shapeGeometry";
import { layoutTextBlock, measureViewerText, viewerFontShorthand } from "./textBox";

function around(points: Point[]): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

export function imageHeightPt(project: Project, image: ImageMark): number {
  const asset = project.assets.find((a) => a.id === image.assetId);
  return asset && asset.widthPx > 0 ? image.widthPt * (asset.heightPx / asset.widthPx) : image.widthPt;
}

/** The box around a mark: a line's points (not its caption), a note's text box, a shape's outline as rotated. */
export function markBounds(project: Project, mark: Mark, legacy: LegacyProject = toLegacyProject(project)): Box {
  if (mark.kind === "line") return around(mark.points);
  if (mark.kind === "shape") {
    const points = shapeOutline(mark)?.points;
    return points?.length ? around(points) : { left: mark.x, top: mark.y, right: mark.x + mark.widthPt, bottom: mark.y + mark.heightPt };
  }
  if (mark.kind === "image") return { left: mark.x, top: mark.y, right: mark.x + mark.widthPt, bottom: mark.y + imageHeightPt(project, mark) };
  const text = legacyText(mark, project);
  const size = text.fontSize ?? legacy.defaultLine.fontSizePt;
  const font = viewerFontShorthand(text.fontFamily ?? legacy.defaultLine.fontFamily, size, getTextLabelBold(text, legacy), text.labelItalic === true);
  const { frame } = layoutTextBlock({
    text: getTextDisplayText(text, legacy),
    left: mark.x,
    baseline: mark.y,
    fontSize: size,
    width: text.widthPt,
    minHeight: text.minHeightPt,
    align: text.align ?? "left",
    underline: false,
    yDown: true,
    measure: (sample) => measureViewerText(sample, font),
  });
  return { left: frame.left, top: frame.top, right: frame.left + frame.width, bottom: frame.top + frame.height };
}

/** The marks showing on a page (hidden shots and scenes left out). */
export function shownMarks(project: Project, page: number, legacy: LegacyProject = toLegacyProject(project)): Mark[] {
  const ids = new Set([
    ...annotationsForPage(legacy, page).filter((line) => isAnnotationVisible(legacy, line)).map((line) => line.id),
    ...textAnnotationsForPage(legacy, page).filter((text) => isTextShown(legacy, text)).map((text) => text.id),
  ]);
  return project.marks.filter((mark) => mark.page === page && (mark.kind === "image" ? !mark.picture : (mark.kind === "shape" ? isShapeShown(project, mark) : ids.has(mark.id))));
}
