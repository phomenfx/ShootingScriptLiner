/*
 * Draws printed pages (model/printLayout.ts) into a PDF: the shot list, setups,
 * storyboard and gear list, in a file of their own or with the lined script.
 */
import { clip, endPath, grayscale, LineCapStyle, PDFDocument, popGraphicsState, pushGraphicsState, concatTransformationMatrix, rectangle, rgb, StandardFonts, degrees, type PDFFont, type PDFPage } from "pdf-lib";
import type { DrawOp, Measure, PrintPage } from "../model/printLayout";
import { printView, type PrintView } from "../model/printView";
import type { Project } from "../model/types";
import { markPainter, type MarkPainter } from "./pdfExport";
import { printable, resolvePdfExportFont } from "./pdfExportFonts";
import { formatSize } from "./planSizes";
import { wallSizes } from "./planWalls";

type Face = { font: PDFFont; clean: (text: string) => string };
type Fonts = { regular: Face; bold: Face };

async function loadFonts(doc: PDFDocument, family: string): Promise<Fonts> {
  const face = (font: PDFFont): Face => ({ font, clean: (text) => printable(font, text) });
  try {
    return { regular: face(await resolvePdfExportFont(doc, family, false)), bold: face(await resolvePdfExportFont(doc, family, true)) };
  } catch {
    // The bundled fonts could not load: the PDF's own Helvetica still works.
    return { regular: face(await doc.embedFont(StandardFonts.Helvetica)), bold: face(await doc.embedFont(StandardFonts.HelveticaBold)) };
  }
}

/** The two strokes of a tick, in parts of its box. */
const TICK: [start: [number, number], end: [number, number]][] = [
  [[0.2, 0.52], [0.42, 0.75]],
  [[0.42, 0.75], [0.82, 0.25]],
];

/** A color, or as much of it as `amount` over white. */
const hexColor = (hex: string, amount = 1) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0x888888;
  const part = (shift: number) => 1 - (1 - ((n >> shift) & 255) / 255) * amount;
  return rgb(part(16), part(8), part(0));
};

export type PageWriter = {
  /** Text widths in the fonts that will print. */
  measure: Measure;
  /** Adds pages at the end, or from a page on. */
  add: (project: Project, pages: PrintPage[], at?: number) => Promise<void>;
};

export async function pageWriter(doc: PDFDocument, family: string, paint: MarkPainter = markPainter(doc)): Promise<PageWriter> {
  const fonts = await loadFonts(doc, family);
  const face = (bold: boolean) => (bold ? fonts.bold : fonts.regular);

  /** The lengths of walls, along the inside of each, as on screen. */
  const drawSizes = (page: PDFPage, { view, scale }: PrintView, sheetH: number) => {
    if (!scale) return;
    const { font, clean } = fonts.regular;
    for (const wall of view.marks) {
      if (wall.kind !== "shape" || wall.shape !== "wall") continue;
      const size = wallSizes(view.marks).get(wall.id);
      if (!size) continue;
      const { from, to, side } = size;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const text = clean(formatSize(length, scale));
      const width = font.widthOfTextAtSize(text, 10);
      if (length < width + 14) continue;
      const out = (-side * wall.heightPt) / 2 - side * 9;
      const mid = { x: (from.x + to.x) / 2 - ((to.y - from.y) / length) * out, y: (from.y + to.y) / 2 + ((to.x - from.x) / length) * out };
      let turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
      if (turn > 90.01) turn -= 180;
      else if (turn <= -89.99) turn += 180;
      const a = (turn * Math.PI) / 180;
      // From the middle to where the text starts: half its width back along the line, and a little down.
      const at = { x: mid.x - (Math.cos(a) * width) / 2 - Math.sin(a) * 3.5, y: mid.y - (Math.sin(a) * width) / 2 + Math.cos(a) * 3.5 };
      // On a white plate, as on screen, to be read over a dark picture.
      const plate = { x: mid.x - Math.cos(a) * (width / 2 + 3) - Math.sin(a) * 6.5, y: mid.y - Math.sin(a) * (width / 2 + 3) + Math.cos(a) * 6.5 };
      page.drawRectangle({ x: plate.x, y: sheetH - plate.y, width: width + 6, height: 13, color: grayscale(1), rotate: degrees(-turn) });
      page.drawText(text, { x: at.x, y: sheetH - at.y, size: 10, font, color: grayscale(0.27), rotate: degrees(-turn) });
    }
  };

  /** The edge of a sheet or a frame. */
  const outline = (page: PDFPage, x: number, y: number, width: number, height: number) => page.drawRectangle({ x, y, width, height, borderColor: grayscale(0.35), borderWidth: 0.75 });

  const drawOp = async (page: PDFPage, H: number, o: DrawOp, project: Project) => {
    if (o.op === "fill") page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: o.color ? hexColor(o.color, o.amount) : grayscale(o.gray) });
    else if (o.op === "line") page.drawLine({ start: { x: o.x1, y: H - o.y1 }, end: { x: o.x2, y: H - o.y2 }, thickness: o.widthPt, color: grayscale(o.gray) });
    else if (o.op === "box") {
      page.drawRectangle({ x: o.x, y: H - o.y - o.size, width: o.size, height: o.size, borderColor: grayscale(0.25), borderWidth: o.widthPt });
      const at = (x: number, y: number) => ({ x: o.x + o.size * x, y: H - o.y - o.size * y });
      for (const [start, end] of o.ticked ? TICK : []) page.drawLine({ start: at(...start), end: at(...end), thickness: o.widthPt * 1.75, color: grayscale(0.1), lineCap: LineCapStyle.Round });
    }
    else if (o.op === "frame") outline(page, o.x, H - o.y - o.h, o.w, o.h);
    else if (o.op === "dot") page.drawCircle({ x: o.x, y: H - o.y, size: o.r, color: hexColor(o.color) });
    else if (o.op === "text") {
      const { font, clean } = face(o.bold);
      const text = clean(o.text);
      if (text) page.drawText(text, { x: o.x, y: H - o.y, size: o.sizePt, font, color: grayscale(o.gray), ...(o.up && { rotate: degrees(90) }) });
    } else {
      const sheet = printView(project, o.ref);
      if (!sheet) return;
      const { widthPt: w, heightPt: h } = sheet;
      const k = o.w / w;
      // The sheet's own points, moved and shrunk into its place, with nothing past its edge.
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(k, 0, 0, k, o.x, H - o.y - h * k), rectangle(0, 0, w, h), clip(), endPath());
      await paint(page, 1, w, h, sheet.view, undefined, sheet);
      if (o.sizes) drawSizes(page, sheet, h);
      page.pushOperators(popGraphicsState());
      outline(page, o.x, H - o.y - h * k, o.w, h * k);
    }
  };

  return {
    measure: (text, size, bold) => face(bold).font.widthOfTextAtSize(face(bold).clean(text), size),
    add: async (project, pages, at = doc.getPageCount()) => {
      for (const [i, { widthPt, heightPt, ops }] of pages.entries()) {
        const page = doc.insertPage(at + i, [widthPt, heightPt]);
        for (const op of ops) await drawOp(page, heightPt, op, project);
      }
    },
  };
}
