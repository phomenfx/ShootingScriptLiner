/*
 * Lays out line captions and notes for the page. Layouts are kept per mark and
 * used again until something they depend on changes, so moving one mark does
 * not measure and redraw all the others.
 */
import { useSyncExternalStore } from "react";
import {
  getLineFontFamily,
  getLineFontSizePt,
  getLineLabelBold,
  getLineScriptLabels,
  getTextDisplayText,
  getTextLabelBold,
  lineEndIndexForContLabel,
  resolveLineStyle,
  resolveTextColor,
} from "../../lib/annotationUtils";
import { fontsLoaded, onFontsLoaded } from "../../lib/bundledFonts";
import { normalizedToPx } from "../../lib/coords";
import {
  primaryLabelAnchor,
  primaryLabelPositionPx,
  primaryLayoutForLine,
  secondaryLabelAnchor,
  secondaryLabelPositionPx,
  secondaryLayoutForLine,
} from "../../lib/labelLayout";
import { layoutTextBlock, measureViewerText, pinBlockToOrigin, viewerFontShorthand, type LaidOutRun, type TextFrame } from "../../lib/textBox";
import type { Mark, ProjectSettings } from "../../model/types";
import type { LineAnnotation, LineStyle, TextAlign, TextAnnotation } from "../../types/annotations";
import type { Project } from "../../types/project";

type Halo = { color: string; widthPx: number };

export type PlacedLabel = {
  line: LineAnnotation;
  which: "primary" | "secondary";
  /** Line point the origin is offset from. */
  anchor: { x: number; y: number };
  align: TextAlign;
  frame: TextFrame;
  runs: LaidOutRun[];
  fill: string;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  /** The outline around the letters. */
  halo: Halo | undefined;
};

export type PlacedNote = {
  text: TextAnnotation;
  frame: TextFrame;
  runs: LaidOutRun[];
  fill: string;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  /** The outline around the letters. */
  halo: Halo | undefined;
};

/** Everything besides the mark itself that a layout depends on. */
export type Placing = {
  project: Project;
  settings: ProjectSettings;
  width: number;
  height: number;
  /** Page pixels per point. */
  labelScale: number;
  /** How many fonts have loaded: text is measured again when one arrives. */
  fonts: number;
};

type DrawnLine = { labels: PlacedLabel[]; style: LineStyle };

/** Of the project, only its shots (and the settings) change how a mark looks. */
const dependsOn = (at: Placing) => [at.project.scenes, at.settings, at.width, at.height, at.labelScale, at.fonts];

/** Keeps the last result for each mark. A changed mark is a new object, so it never finds an old result. */
function kept<K extends object, T>(make: (item: K, mark: Mark | undefined, at: Placing) => T) {
  const last = new WeakMap<K, { needs: unknown[]; out: T }>();
  return (item: K, mark: Mark | undefined, at: Placing): T => {
    const hit = last.get(item);
    const needs = [mark, ...dependsOn(at)];
    if (hit && needs.every((need, i) => need === hit.needs[i])) return hit.out;
    const out = make(item, mark, at);
    last.set(item, { needs, out });
    return out;
  };
}

export const useFontsLoaded = () => useSyncExternalStore(onFontsLoaded, fontsLoaded, fontsLoaded);

const textHalo = (outline: { color: string; widthPt: number } | undefined, labelScale: number): Halo | undefined =>
  outline && outline.widthPt > 0 ? { color: outline.color, widthPx: outline.widthPt * labelScale } : undefined;

/** A line's look and its captions. */
export const placeLine = kept((line: LineAnnotation, mark, { project, width, height, labelScale }): DrawnLine => {
  const style = resolveLineStyle(line, project);
  const halo = textHalo(mark?.kind === "line" ? mark.caption.outline : undefined, labelScale);
  const labels = getLineScriptLabels(line, project);
  const startPoint = line.points[0];
  const endPoint = line.points[line.points.length - 1];
  if (!startPoint || !endPoint) return { labels: [], style };
  const p0 = normalizedToPx(startPoint, width, height);
  const p1 = normalizedToPx(endPoint, width, height);
  const fontSizePx = getLineFontSizePt(line, project) * labelScale;
  const fontFamily = getLineFontFamily(line, project);
  const bold = getLineLabelBold(line, project);
  const italic = line.labelItalic === true;
  const underline = line.labelUnderline === true;
  const fill = style.color;
  const measure = (sample: string) =>
    measureViewerText(sample, viewerFontShorthand(fontFamily, fontSizePx, bold, italic));
  const place = (
    which: "primary" | "secondary",
    text: string,
    parent: { x: number; y: number },
    origin: { x: number; y: number },
    widthPt: number | undefined,
    minHeightPt: number | undefined,
    align: TextAlign
  ): PlacedLabel => {
    const laid = pinBlockToOrigin(
      layoutTextBlock({
        text,
        left: origin.x,
        baseline: origin.y,
        fontSize: fontSizePx,
        width: widthPt != null ? widthPt * labelScale : undefined,
        minHeight: minHeightPt != null ? minHeightPt * labelScale : undefined,
        align,
        underline,
        yDown: true,
        measure,
      }),
      align,
      origin,
      true
    );
    return {
      line,
      which,
      anchor: parent,
      align,
      frame: laid.frame,
      runs: laid.runs,
      fill,
      fontFamily,
      bold,
      italic,
      halo,
    };
  };
  const placed: PlacedLabel[] = [];
  if (labels.primary) {
    const parent = primaryLabelAnchor(p0);
    const pos = primaryLabelPositionPx(parent, primaryLayoutForLine(line, project), labelScale);
    placed.push(
      place(
        "primary",
        labels.primary,
        parent,
        pos,
        line.labelWidthPt,
        line.labelMinHeightPt,
        line.labelAlign ?? "left"
      )
    );
  }
  if (labels.secondary) {
    const parent = secondaryLabelAnchor(p0, p1, lineEndIndexForContLabel(line));
    const pos = secondaryLabelPositionPx(
      parent,
      fontSizePx,
      secondaryLayoutForLine(line, project),
      labelScale
    );
    placed.push(
      place(
        "secondary",
        labels.secondary,
        parent,
        pos,
        line.secondaryWidthPt,
        line.secondaryMinHeightPt,
        line.secondaryAlign ?? "left"
      )
    );
  }
  return { labels: placed, style };
});

export const placeNote = kept((text: TextAnnotation, mark, { project, width, height, labelScale }): PlacedNote => {
  const fontSizePx = (text.fontSize ?? project.defaultLine.fontSizePt) * labelScale;
  const fontFamily = text.fontFamily ?? project.defaultLine.fontFamily;
  const bold = getTextLabelBold(text, project);
  const italic = text.labelItalic === true;
  const laid = layoutTextBlock({
    text: getTextDisplayText(text, project),
    left: text.x * width,
    baseline: text.y * height,
    fontSize: fontSizePx,
    width: text.widthPt != null ? text.widthPt * labelScale : undefined,
    minHeight: text.minHeightPt != null ? text.minHeightPt * labelScale : undefined,
    align: text.align ?? "left",
    underline: text.labelUnderline === true,
    yDown: true,
    measure: (sample) =>
      measureViewerText(sample, viewerFontShorthand(fontFamily, fontSizePx, bold, italic)),
  });
  return {
    text,
    frame: laid.frame,
    runs: laid.runs,
    fill: resolveTextColor(text, project),
    fontFamily,
    bold,
    italic,
    halo: textHalo(mark?.kind === "text" ? mark.outline : undefined, labelScale),
  };
});
