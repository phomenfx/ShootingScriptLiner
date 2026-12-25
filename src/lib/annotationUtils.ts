import type { LineAnnotation, LineEnding, LineStyle, NormalizedPoint, TextAnnotation } from "../types/annotations";
import { DEFAULT_LINE_LOCKS, UNLINKED_LINE_LOCKS, isTextAnnotation, type TextFieldLocks } from "../types/annotations";
import type { Project, Scene, Shot } from "../types/project";
import { newId } from "./ids";

function findShot(
  project: Project,
  shotId: string | undefined
): { scene: Scene; shot: Shot } | null {
  if (!shotId) return null;
  for (const scene of project.scenes) {
    const shot = scene.shots.find((s) => s.id === shotId);
    if (shot) return { scene, shot };
  }
  return null;
}

export function isAnnotationVisible(
  project: Project,
  line: LineAnnotation
): boolean {
  if (!line.shotId) return true;
  const found = findShot(project, line.shotId);
  if (!found) return true;
  return found.scene.visible && found.shot.visible;
}

export function getLineDisplayLabel(line: LineAnnotation, project: Project): string {
  if (line.displayLabel !== undefined) return line.displayLabel;
  if (line.locks.label === false && line.label !== undefined && line.label !== "") {
    return line.label;
  }
  if (line.shotId) {
    const found = findShot(project, line.shotId);
    if (found) return found.shot.caption;
  }
  return line.label ?? "";
}

export function getTextDisplayText(text: TextAnnotation, project: Project): string {
  if (text.displayLabel !== undefined) return text.displayLabel;
  const found = text.shotId ? findShot(project, text.shotId) : null;
  const caption = found?.shot.caption ?? "";
  if (text.followShot && found) return caption;
  if (text.text.trim()) return text.text;
  if (found) return caption;
  return text.text;
}

/** Primary + optional secondary "(cont.)" for margin continuation (see `marginContinuation`). */
export function getLineScriptLabels(
  line: LineAnnotation,
  project: Project
): { primary: string; secondary?: string } {
  if (!line.showLabel) return { primary: "" };
  const base = getLineDisplayLabel(line, project);
  if (line.marginContinuation === "top") {
    return { primary: base ? `${base} (cont.)` : "(cont.)" };
  }
  if (line.marginContinuation === "bottom") {
    return { primary: base, secondary: "(cont.)" };
  }
  return { primary: base };
}

export function resolveLineStyle(line: LineAnnotation, project: Project): LineStyle {
  const found = line.shotId ? findShot(project, line.shotId) : null;
  const style = { ...line.style };

  if (line.locks.color && found) {
    style.color = found.shot.color;
  }
  return style;
}

export function getLineFontFamily(line: LineAnnotation, project: Project): string {
  return line.fontFamily || project.defaultLine.fontFamily;
}

export function getLineFontSizePt(line: LineAnnotation, project: Project): number {
  return line.fontSizePt ?? project.defaultLine.fontSizePt;
}

export function getLineLabelBold(line: LineAnnotation, project: Project): boolean {
  return line.labelBold ?? project.defaultLine.labelBold;
}

export function getTextLabelBold(text: TextAnnotation, project: Project): boolean {
  return text.labelBold ?? project.defaultLine.labelBold;
}

function textFieldLocks(text: TextAnnotation): TextFieldLocks {
  return {
    shotId: text.locks?.shotId === true,
    color: text.locks?.color === true,
  };
}

/** A locked note uses the linked shot color. Otherwise it uses its own color. */
export function resolveTextColor(text: TextAnnotation, project: Project): string {
  if (textFieldLocks(text).color && text.shotId) {
    const found = findShot(project, text.shotId);
    if (found) return found.shot.color;
  }
  return text.color;
}

function textIsVisible(text: TextAnnotation): boolean {
  return text.showText !== false;
}

/** A note is drawn when it is shown and its shot and scene are not hidden. */
export function isTextShown(project: Project, text: TextAnnotation): boolean {
  if (!textIsVisible(text)) return false;
  if (!text.shotId) return true;
  const found = findShot(project, text.shotId);
  return !found || (found.scene.visible && found.shot.visible);
}

/** Endpoint index used for bottom-margin secondary “(cont.)” label (prefer arrow end). */
export function lineEndIndexForContLabel(line: LineAnnotation): 0 | 1 {
  if (line.style.end.cap !== "none") return 1;
  if (line.style.start.cap !== "none") return 0;
  return 1;
}

function templateForNewLine(
  project: Project,
  endOverride?: Partial<LineEnding>
): Pick<
  LineAnnotation,
  "style" | "fontFamily" | "fontSizePt" | "labelBold" | "labelItalic" | "labelUnderline"
> {
  const lineAnnotations = project.annotations.filter(
    (a): a is LineAnnotation => a.kind === "line"
  );
  const last = lineAnnotations[lineAnnotations.length - 1];

  if (project.inheritLineFromPrevious && last) {
    return {
      style: {
        ...last.style,
        start: { ...last.style.start },
        end: { ...last.style.end, ...endOverride },
      },
      fontFamily: last.fontFamily,
      fontSizePt: last.fontSizePt,
      labelBold: last.labelBold,
      labelItalic: last.labelItalic === true,
      labelUnderline: last.labelUnderline === true,
    };
  }

  const d = project.defaultLine;
  return {
    style: {
      stroke: d.stroke,
      widthPt: d.widthPt,
      color: project.defaultShotColor,
      start: { ...d.start },
      end: { ...d.end, ...endOverride },
    },
    fontFamily: d.fontFamily,
    fontSizePt: d.fontSizePt,
    labelBold: d.labelBold,
    labelItalic: false,
    labelUnderline: false,
  };
}

export function createLineFromShot(
  page: number,
  points: NormalizedPoint[],
  project: Project,
  shotId: string | undefined
): LineAnnotation {
  const found = shotId ? findShot(project, shotId) : null;
  const tmpl = templateForNewLine(project);
  const color = found?.shot.color ?? project.defaultShotColor;

  return {
    id: newId(),
    kind: "line",
    page,
    points,
    style: { ...tmpl.style, color },
    fontFamily: tmpl.fontFamily,
    fontSizePt: tmpl.fontSizePt,
    labelBold: tmpl.labelBold,
    labelItalic: tmpl.labelItalic,
    labelUnderline: tmpl.labelUnderline,
    shotId,
    showLabel: true,
    locks: shotId ? { ...DEFAULT_LINE_LOCKS } : { ...UNLINKED_LINE_LOCKS },
  };
}

function cloneLineStyle(style: LineStyle): LineStyle {
  return {
    ...style,
    start: { ...style.start },
    end: { ...style.end },
  };
}

export function cloneLine(line: LineAnnotation, page?: number): LineAnnotation {
  const offset = 0.02;
  return {
    ...line,
    id: newId(),
    page: page ?? line.page,
    points: line.points.map((point) => ({ x: point.x + offset, y: point.y + offset })),
    style: cloneLineStyle(line.style),
    locks: { ...line.locks },
    marginContinuation: undefined,
  };
}

export function annotationsForPage(
  project: Project,
  page: number
): LineAnnotation[] {
  return project.annotations.filter(
    (a): a is LineAnnotation => a.kind === "line" && a.page === page
  );
}

export function textAnnotationsForPage(project: Project, page: number): TextAnnotation[] {
  return project.annotations.filter(
    (a): a is TextAnnotation => isTextAnnotation(a) && a.page === page
  );
}

export function cacheKeyFor(name: string, scriptFileName: string | undefined): string {
  const safe = name.replace(/[^\w.-]+/g, "_") || "project";
  return `${safe}__${scriptFileName ?? "none"}`;
}
