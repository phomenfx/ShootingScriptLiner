import {
  BlendMode,
  LineJoinStyle,
  PDFDocument,
  TextRenderingMode,
  setLineJoin,
  setLineWidth,
  setStrokingRgbColor,
  setTextRenderingMode,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { isLineAnnotation, isTextAnnotation, type LineCap, type TextAlign } from "../types/annotations";
import {
  getLineFontSizePt,
  getLineScriptLabels,
  getLineFontFamily,
  getLineLabelBold,
  getTextLabelBold,
  getTextDisplayText,
  resolveTextColor,
  lineEndIndexForContLabel,
  isAnnotationVisible,
  isTextShown,
  resolveLineStyle,
} from "./annotationUtils";
import {
  normToPdf,
  primaryLabelAnchor,
  primaryLabelPositionPdf,
  primaryLayoutForLine,
  secondaryLabelAnchor,
  secondaryLabelPositionPdf,
  secondaryLayoutForLine,
} from "./labelLayout";
import { endingGeometry, shaftEnds } from "./geometry";
import { legacyEnding, toLegacyProject } from "../legacy/legacyView";
import { polylineStrands, segmentStrands, smoothSpan, trimPolyline, type StrokeStrand } from "./strokeGeometry";
import { segmentLook } from "../model/segments";
import type { Asset, ImageMark, Mark, Project, ShapeMark } from "../model/types";
import { levelOf, levelsIn, stackOrder } from "../model/stacking";
import { assetBlob } from "./assetStore";
import { moveArrows } from "./ink";
import { planParts, type WallEdges } from "./planDrawing";
import { DEFAULT_PDF_OPTIONS, markPrints, pagesToKeep, type PdfExportOptions } from "../model/pdfOptions";
import { isShapeShown, outlineStrands, shapeColor, shapeFill, shapeHalo, shapeHasStroke, shapeOutline, stampFill, stampScalePercent, stampTip } from "./shapeGeometry";
import { drawPdfLineCap } from "./pdfLineCaps";
import { printable, resolvePdfExportFont } from "./pdfExportFonts";
import {
  UNDERLINE_THICKNESS_EM,
  italicBaselineMatrix,
  layoutTextBlock,
  pinBlockToOrigin,
} from "./textBox";

function hexToRgb(hex: string) {
  const h = hex.replace("#", "").trim();
  if (h.length === 3) {
    return rgb(
      parseInt(h[0]! + h[0], 16) / 255,
      parseInt(h[1]! + h[1], 16) / 255,
      parseInt(h[2]! + h[2], 16) / 255
    );
  }
  if (h.length !== 6) return rgb(0, 0, 0);
  return rgb(
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255
  );
}

/** Text once more as a wide stroke in the outline color, to go under it. */
function drawTextHalo(page: PDFPage, text: string, place: { x: number; y: number; size: number; font: PDFFont }, halo: { color: string; widthPt: number }): void {
  const ink = hexToRgb(halo.color);
  page.pushOperators(
    pushGraphicsState(),
    setTextRenderingMode(TextRenderingMode.Outline),
    setLineWidth(halo.widthPt * 2),
    setLineJoin(LineJoinStyle.Round),
    setStrokingRgbColor(ink.red, ink.green, ink.blue)
  );
  page.drawText(text, { ...place, color: ink });
  page.pushOperators(popGraphicsState());
}

function drawWrappedPdfText(
  page: PDFPage,
  font: PDFFont,
  text: string,
  left: number,
  baseline: number,
  fontSize: number,
  widthPt: number | undefined,
  align: TextAlign,
  underline: boolean,
  italic: boolean,
  color: ReturnType<typeof hexToRgb>,
  pinOrigin = false,
  halo?: { color: string; widthPt: number }
) {
  const haloInk = halo && halo.widthPt > 0 ? hexToRgb(halo.color) : null;
  const safe = printable(font, text);
  if (!safe) return;
  const laid = layoutTextBlock({
    text: safe,
    left,
    baseline,
    fontSize,
    width: widthPt,
    align,
    underline,
    yDown: false,
    measure: (sample) => font.widthOfTextAtSize(sample, fontSize),
  });
  const block = pinOrigin
    ? pinBlockToOrigin(laid, align, { x: left, y: baseline }, false)
    : laid;
  for (const run of block.runs) {
    if (run.text) {
      if (italic) {
        const matrix = italicBaselineMatrix(run.baseline);
        page.pushOperators(
          pushGraphicsState(),
          concatTransformationMatrix(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
        );
      }
      if (halo && haloInk) drawTextHalo(page, run.text, { x: run.x, y: run.baseline, size: fontSize, font }, halo);
      page.drawText(run.text, {
        x: run.x,
        y: run.baseline,
        size: fontSize,
        font,
        color,
      });
      if (italic) page.pushOperators(popGraphicsState());
    }
    if (run.underline && haloInk && halo) {
      page.drawLine({
        start: { x: run.underline.x1, y: run.underline.y },
        end: { x: run.underline.x2, y: run.underline.y },
        thickness: Math.max(0.4, fontSize * UNDERLINE_THICKNESS_EM) + halo.widthPt * 2,
        color: haloInk,
      });
    }
    if (run.underline) {
      page.drawLine({
        start: { x: run.underline.x1, y: run.underline.y },
        end: { x: run.underline.x2, y: run.underline.y },
        thickness: Math.max(0.4, fontSize * UNDERLINE_THICKNESS_EM),
        color,
      });
    }
  }
}

/** What a floor plan or frame shows besides its marks. */
export type PaintExtras = {
  /** What is written under cameras, and those over a 180-degree line. */
  captions?: Map<string, string>;
  over?: Set<string>;
  edges?: Map<string, WallEdges>;
};

export type MarkPainter = ReturnType<typeof markPainter>;

/**
 * Draws marks onto pages of a PDF. Fonts and pictures go into the file once,
 * however many pages use them.
 */
export function markPainter(doc: PDFDocument) {
  const fontCache = new Map<string, Awaited<ReturnType<typeof resolvePdfExportFont>>>();
  const getFont = async (fontFamily: string, bold: boolean) => {
    const key = `${fontFamily}\0${bold}`;
    let font = fontCache.get(key);
    if (!font) {
      font = await resolvePdfExportFont(doc, fontFamily, bold);
      fontCache.set(key, font);
    }
    return font;
  };

  // Each picture is embedded once, however many times it is placed.
  const embeddedAssets = new Map<string, PDFImage | null>();
  const embedAsset = async ({ id, type, widthPx }: Asset): Promise<PDFImage | null> => {
    if (embeddedAssets.has(id)) return embeddedAssets.get(id)!;
    const blob = assetBlob(id);
    let image: PDFImage | null = null;
    if (blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      image = type === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      // A photo that says it is turned is stored lying down, and a PDF would show it that way.
      if (image.width !== widthPx) image = await doc.embedJpg(await redrawn(blob));
    }
    embeddedAssets.set(id, image);
    return image;
  };

  /** Draws the marks of page `pageNum` of `source` on a page of `pw` by `ph` points. */
  return async (page: PDFPage, pageNum: number, pw: number, ph: number, source: Project, options: PdfExportOptions = DEFAULT_PDF_OPTIONS, extras: PaintExtras = {}): Promise<void> => {
    const project = toLegacyProject(source);
    const v2ById = new Map(source.marks.map((mark) => [mark.id, mark]));
    // A line counts as printed for its caption even when line strokes are off.
    const lineOptions = { ...options, include: { ...options.include, lines: true } };
    const prints = (id: string, opts = options) => {
      const mark = v2ById.get(id);
      return !mark || markPrints(source, mark, opts);
    };

    // Back to front, as on screen: on each level, images, then shapes, lines and notes. Highlights go under them all.
    const onPage = source.marks.filter((mark) => mark.page === pageNum);
    const isHighlight = (mark: Mark) => mark.kind === "shape" && mark.shape === "highlight";
    const drawShapes = async (shapes: Mark[]) => {
      for (const mark of shapes) {
        if (mark.kind === "shape" && isShapeShown(source, mark) && markPrints(source, mark, options)) await drawShape(page, pw, ph, source, mark, getFont, extras);
      }
    };
    const drawImage = async (mark: ImageMark) => {
      const asset = source.assets.find((a) => a.id === mark.assetId);
      const embedded = asset ? await embedAsset(asset) : null;
      if (!asset || !embedded) return;
      const heightPt = asset.widthPx > 0 ? mark.widthPt * (asset.heightPx / asset.widthPx) : mark.widthPt;
      page.drawImage(embedded, { x: mark.x, y: ph - mark.y - heightPt, width: mark.widthPt, height: heightPt });
    };
    // A page's own picture lies under everything.
    const pictures = onPage.filter((mark) => mark.kind === "image" && mark.picture);
    if (options.include.shapes) for (const mark of pictures) await drawImage(mark as ImageMark);
    const drawn = onPage.filter((mark) => !isHighlight(mark) && !pictures.includes(mark));
    await drawShapes(stackOrder(onPage.filter(isHighlight)));
    const levels = levelsIn(drawn);
    for (const level of levels) {
      const here = (id: string) => levelOf(v2ById.get(id)) === level;

      if (options.include.shapes) {
        for (const mark of drawn) if (mark.kind === "image" && levelOf(mark) === level) await drawImage(mark);
      }
      await drawShapes(stackOrder(drawn.filter((mark) => levelOf(mark) === level)));

      // Hidden shots and scenes stay out of the PDF, as they are off the page on screen.
      const lines = project.annotations.filter(
        (a) => isLineAnnotation(a) && a.page === pageNum && isAnnotationVisible(project, a) && here(a.id) && prints(a.id, lineOptions)
      );
      const texts = project.annotations.filter(
        (a) => isTextAnnotation(a) && a.page === pageNum && isTextShown(project, a) && here(a.id) && prints(a.id)
      );

      for (const line of lines) {
        if (!isLineAnnotation(line)) continue;
        const style = resolveLineStyle(line, project);
        const found = v2ById.get(line.id);
        const mark = found?.kind === "line" ? found : undefined;
        const startNorm = line.points[0];
        const endNorm = line.points[line.points.length - 1];
        if (!startNorm || !endNorm || line.points.length < 2) continue;
        const pts = mark
          ? mark.points.map((point) => ({ x: point.x, y: ph - point.y }))
          : line.points.map((point) => normToPdf(point.x, point.y, pw, ph));
        const last = pts.length - 1;
        if (last < 1) continue;
        const ink = hexToRgb(style.color);
        const startInset = endingGeometry(style.start, style.widthPt)?.shaftInsetPt ?? 0;
        const endInset = endingGeometry(style.end, style.widthPt)?.shaftInsetPt ?? 0;
        const strands: StrokeStrand[] = [];
        const smooth = !!mark?.smooth && last > 1;
        for (let index = 0; index < last; index += 1) {
          const start = pts[index]!;
          const end = pts[index + 1]!;
          const look = mark
            ? segmentLook(mark, index)
            : { pattern: style.stroke === "solid" ? "straight" : style.stroke, widthPt: style.widthPt };
          const [shaftStart, shaftEnd] = shaftEnds(start, end, index === 0 ? startInset : 0, index === last - 1 ? endInset : 0);
          // Build strands with y pointing down, as on screen, so sided patterns land on the same side; then flip for the PDF.
          const flip = (point: { x: number; y: number }) => ({ x: point.x, y: ph - point.y });
          const built = smooth
            ? polylineStrands(
                trimPolyline(smoothSpan(pts.map(flip), index, false), index === 0 ? startInset : 0, index === last - 1 ? endInset : 0),
                look.pattern,
                look.widthPt,
                look
              )
            : segmentStrands(flip(shaftStart), flip(shaftEnd), look.pattern, look.widthPt, look);
          for (const strand of built) {
            if (strand.export) strands.push({ ...strand, points: strand.points.map(flip) });
          }
        }

        const p0 = pts[0]!;
        const p1 = pts[last]!;
        const startAngle = Math.atan2(pts[1]!.y - p0.y, pts[1]!.x - p0.x);
        const endAngle = Math.atan2(p1.y - pts[last - 1]!.y, p1.x - pts[last - 1]!.x);
        const mid = mark?.mid ? legacyEnding(mark.mid) : null;
        const drawEndings = (color: string, haloPt: number) => {
          drawPdfLineCap(page, p0.x, p0.y, startAngle, style.start, color, style.widthPt, true, haloPt);
          drawPdfLineCap(page, p1.x, p1.y, endAngle, style.end, color, style.widthPt, false, haloPt);
          if (!mid) return;
          for (let index = 1; index < last; index += 1) {
            const at = pts[index]!;
            const before = pts[index - 1]!;
            // On a smooth line the marker follows the curve through the point.
            const after = smooth ? pts[index + 1]! : at;
            drawPdfLineCap(page, at.x, at.y, Math.atan2(after.y - before.y, after.x - before.x), mid, color, style.widthPt, false, haloPt);
          }
        };
        // Outline: a halo under the whole line, every strand and ending, before the line itself.
        const lineHalo = mark?.outline && mark.outline.widthPt > 0 ? mark.outline : null;
        if (lineHalo && options.include.lines) {
          const haloInk = hexToRgb(lineHalo.color);
          for (const strand of strands) drawStrand(page, { ...strand, widthPt: strand.widthPt + lineHalo.widthPt * 2 }, haloInk);
          drawEndings(lineHalo.color, lineHalo.widthPt);
        }
        if (options.include.lines) {
          for (const strand of strands) drawStrand(page, strand, ink);
          drawEndings(style.color, 0);
        }

        if (line.showLabel && options.include.captions) {
          const { primary, secondary } = getLineScriptLabels(line, project);
          const fs = getLineFontSizePt(line, project);
          const labelFont = await getFont(
            getLineFontFamily(line, project),
            getLineLabelBold(line, project)
          );
          const color = hexToRgb(style.color);
          const italic = line.labelItalic === true;
          const underline = line.labelUnderline === true;
          if (primary) {
            const parent = primaryLabelAnchor(startNorm);
            const pos = primaryLabelPositionPdf(
              parent,
              pw,
              ph,
              primaryLayoutForLine(line, project)
            );
            drawWrappedPdfText(
              page,
              labelFont,
              primary,
              pos.x,
              pos.y,
              fs,
              line.labelWidthPt,
              line.labelAlign ?? "left",
              underline,
              italic,
              color,
              true,
              mark?.caption.outline
            );
          }
          if (secondary) {
            const parent = secondaryLabelAnchor(
              startNorm,
              endNorm,
              lineEndIndexForContLabel(line)
            );
            const pos = secondaryLabelPositionPdf(
              parent,
              pw,
              ph,
              fs,
              secondaryLayoutForLine(line, project)
            );
            drawWrappedPdfText(
              page,
              labelFont,
              secondary,
              pos.x,
              pos.y,
              fs,
              line.secondaryWidthPt,
              line.secondaryAlign ?? "left",
              underline,
              italic,
              color,
              true,
              mark?.caption.outline
            );
          }
        }
      }

      const noteOutline = (id: string) => {
        const mark = v2ById.get(id);
        return mark?.kind === "text" ? mark.outline : undefined;
      };
      for (const t of texts) {
        if (!isTextAnnotation(t)) continue;
        const tp = normToPdf(t.x, t.y, pw, ph);
        const textFont = await getFont(
          t.fontFamily ?? project.defaultLine.fontFamily,
          getTextLabelBold(t, project)
        );
        drawWrappedPdfText(
          page,
          textFont,
          getTextDisplayText(t, project),
          tp.x,
          tp.y,
          t.fontSize ?? 11,
          t.widthPt,
          t.align ?? "left",
          t.labelUnderline === true,
          t.labelItalic === true,
          hexToRgb(resolveTextColor(t, project)),
          false,
          noteOutline(t.id)
        );
      }
    }
  };
}

/** Draws coverage lines, notes and shapes onto a copy of the script PDF. */
export async function linedPdf(source: Project, pdfBytes: ArrayBuffer, options: PdfExportOptions): Promise<{ doc: PDFDocument; paint: MarkPainter }> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const paint = markPainter(doc);
  const pageCount = doc.getPageCount();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.getPage(i);
    await paint(page, i + 1, page.getWidth(), page.getHeight(), source, options);
  }

  // Pages left out by the export choices are dropped, last first so the numbering holds.
  if (options.pages !== "all") {
    const keep = new Set(
      pagesToKeep(source, options, pageCount, (mark) => {
        if (mark.kind === "image" || !mark.shotId) return true;
        const found = source.scenes.flatMap((scene) => scene.shots.map((shot) => ({ scene, shot }))).find((x) => x.shot.id === mark.shotId);
        return !found || (found.shot.visible && found.scene.visible);
      })
    );
    if (keep.size === 0) throw new Error("Nothing to export: no page has a mark with these choices.");
    for (let i = pageCount - 1; i >= 0; i -= 1) if (!keep.has(i + 1)) doc.removePage(i);
  }
  return { doc, paint };
}

/** The picture as it is seen, as a JPEG. */
async function redrawn(blob: Blob): Promise<ArrayBuffer> {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer();
}

type GetFont = (family: string, bold: boolean) => Promise<PDFFont>;

/** One floor plan item, from the same parts as on screen. */
async function drawPlanItem(page: PDFPage, ph: number, shape: ShapeMark, color: string, getFont: GetFont, extras: PaintExtras): Promise<void> {
  for (const part of planParts(shape, color, { caption: extras.captions?.get(shape.id), over: extras.over?.has(shape.id), edges: extras.edges?.get(shape.id) })) {
    if ("text" in part) {
      const font = await getFont(part.font ?? "Arial", !!part.bold);
      const left = part.at.x - font.widthOfTextAtSize(printable(font, part.text), part.sizePt) / 2;
      drawWrappedPdfText(page, font, part.text, left, ph - part.at.y - part.sizePt * 0.35, part.sizePt, undefined, "left", !!part.underline, !!part.italic, hexToRgb(part.color), false, part.halo);
      continue;
    }
    const d = part.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + (part.closed ? " Z" : "");
    page.drawSvgPath(d, {
      x: 0,
      y: ph,
      ...(part.fill ? { color: hexToRgb(part.fill), opacity: part.opacity ?? 1 } : {}),
      ...(part.stroke ? { borderColor: hexToRgb(part.stroke), borderWidth: part.widthPt ?? 1, ...(part.dash ? { borderDashArray: part.dash } : {}) } : { borderWidth: 0 }),
    });
  }
}

/** One box shape. Points are built top-down like the page, then flipped for the PDF. */
async function drawShape(page: PDFPage, pw: number, ph: number, source: Project, shape: ShapeMark, getFont: GetFont, extras: PaintExtras): Promise<void> {
  const color = shapeColor(source, shape);
  if (shape.plan) return drawPlanItem(page, ph, shape, color, getFont, extras);
  const ink = hexToRgb(color);
  const flip = (point: { x: number; y: number }) => ({ x: point.x, y: ph - point.y });
  const widthPt = shape.stroke?.widthPt ?? 2;
  if (shape.shape === "stamp") {
    const tip = flip(stampTip(shape));
    const ending = { cap: (shape.stamp ?? "arrow") as LineCap, scalePercent: stampScalePercent(shape), filled: !!shape.fill };
    const angle = (-shape.rotation * Math.PI) / 180;
    const halo = shapeHalo(shape);
    const fill = stampFill(source, shape);
    if (halo) drawPdfLineCap(page, tip.x, tip.y, angle, ending, halo.color, widthPt, false, halo.widthPt, { color: halo.color, opacity: fill.opacity < 1 ? 0 : 1 });
    drawPdfLineCap(page, tip.x, tip.y, angle, ending, color, widthPt, false, 0, fill);
    return;
  }
  const outline = shapeOutline(shape);
  if (!outline) return;
  const fill = shapeFill(source, shape);
  const halo = shapeHalo(shape);
  const hasStroke = shapeHasStroke(shape) && !!shape.stroke;
  const d = outline.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + (outline.closed ? " Z" : "");
  // A fill with no stroke still gets its outline around the edge.
  if (halo && !hasStroke && fill && outline.closed) {
    page.drawSvgPath(d, { x: 0, y: ph, borderColor: hexToRgb(halo.color), borderWidth: halo.widthPt * 2 });
  }
  if (fill && outline.closed) {
    // drawSvgPath reads y downward from the given origin, so the page points go in as they are.
    page.drawSvgPath(d, {
      x: 0,
      y: ph,
      color: hexToRgb(fill.color),
      opacity: fill.opacity,
      borderWidth: 0,
      ...(shape.shape === "highlight" ? { blendMode: BlendMode.Multiply } : {}),
    });
  }
  if (!hasStroke) return;
  const stroke = shape.stroke!;
  const strands = outlineStrands(outline, stroke)
    .filter((strand) => strand.export)
    .map((strand) => ({ ...strand, points: strand.points.map(flip) }));
  // The halo goes down first, under every stroke.
  if (halo) {
    const haloInk = hexToRgb(halo.color);
    for (const strand of strands) drawStrand(page, { ...strand, widthPt: strand.widthPt + halo.widthPt * 2 }, haloInk);
  }
  for (const strand of strands) drawStrand(page, strand, ink);
  // A camera move: arrows between the corners of the frame and of the box.
  for (const { from, to, head } of moveArrows(shape, { widthPt: pw, heightPt: ph })) {
    page.drawLine({ start: flip(from), end: flip(to), thickness: widthPt, color: ink });
    page.drawSvgPath(head.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + " Z", { x: 0, y: ph, color: ink, borderWidth: 0 });
  }
}

function drawStrand(page: PDFPage, strand: StrokeStrand, color: ReturnType<typeof hexToRgb>): void {
  const points = strand.points;
  if (points.length < 2) return;
  const paint = (start: StrokeStrand["points"][number], end: StrokeStrand["points"][number], dash?: number[]) => {
    page.drawLine({
      start,
      end,
      thickness: Math.max(0.25, strand.widthPt),
      color,
      opacity: strand.opacity,
      ...(dash ? { dashArray: dash } : {}),
    });
  };
  if (points.length === 2) {
    paint(points[0]!, points[1]!, strand.dash);
    return;
  }
  if (strand.dash) {
    // As one path, so the dashes run on from piece to piece.
    page.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
    page.drawSvgPath(points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${-p.y}`).join(" "), {
      x: 0,
      y: 0,
      borderColor: color,
      borderWidth: Math.max(0.25, strand.widthPt),
      borderOpacity: strand.opacity,
      borderDashArray: strand.dash,
    });
    page.pushOperators(popGraphicsState());
    return;
  }
  for (let index = 0; index < points.length - 1; index += 1) {
    paint(points[index]!, points[index + 1]!);
  }
}
