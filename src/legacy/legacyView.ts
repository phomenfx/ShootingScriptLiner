/**
 * Lines and notes in the shape the page and the PDF draw them in (`src/types`),
 * and back. The project itself is version 2 (`src/model/types`); that shape is
 * from version 1, with positions as fractions of the page.
 */
import { FALLBACK_PAGE, lineFromV1, patternFromV1, textFromV1, v1MarkContext } from "../io/migrateV1";
import { shotCaption } from "../model/captions";
import { sceneNumbers } from "../model/numbering";
import { findShot } from "../model/edits";
import type * as V2 from "../model/types";
import type {
  LineAnnotation,
  LineCap,
  LineEnding,
  LineStroke,
  TextAnnotation,
} from "../types/annotations";
import type { LineDefaults } from "../types/lineDefaults";
import type { Annotation } from "../types/annotations";
import type { Project, Scene } from "../types/project";

/** Endings the page and PDF drawing understand. */
const V1_CAPS = ["none", "square", "circle", "diamond", "arrow", "arrowReversed", "butt", "slash", "bracket", "doubleArrow", "dot"];

/* ---------- version 2 → drawing shapes ---------- */

function legacyStroke(pattern: string): LineStroke {
  if (pattern === "straight") return "solid";
  return patternFromV1(pattern) === pattern ? (pattern as LineStroke) : "solid";
}

export function legacyEnding(ending: V2.Ending): LineEnding {
  return {
    cap: (V1_CAPS.includes(ending.type) ? ending.type : "none") as LineCap,
    scalePercent: ending.sizePct,
    filled: ending.filled,
  };
}

function pageSize(project: V2.Project, page: number): V2.ScriptPage {
  const pages = project.script?.pages ?? [];
  return pages[page - 1] ?? pages[0] ?? FALLBACK_PAGE;
}

export function legacyLine(
  mark: V2.LineMark,
  project: V2.Project
): LineAnnotation {
  const size = pageSize(project, mark.page);
  const linked = findShot(project, mark.shotId);
  const c = mark.caption;
  const line: LineAnnotation = {
    id: mark.id,
    kind: "line",
    page: mark.page,
    points: mark.points.map((point) => ({ x: point.x / size.widthPt, y: point.y / size.heightPt })),
    style: {
      stroke: legacyStroke(mark.stroke.pattern),
      widthPt: mark.stroke.widthPt,
      color: mark.color ?? linked?.shot.color ?? "#FF0000",
      start: legacyEnding(mark.start),
      end: legacyEnding(mark.end),
    },
    fontFamily: c.font,
    fontSizePt: c.sizePt,
    labelBold: c.bold,
    shotId: linked ? mark.shotId : undefined,
    label: c.text,
    displayLabel:
      c.text === undefined && linked && mark.own && Object.keys(mark.own).length > 0
        ? shotCaption(project, linked, mark.own)
        : undefined,
    showLabel: c.show,
    locks: linked
      ? {
          shotId: true,
          label: c.text === undefined,
          color: mark.color === undefined,
        }
      : { shotId: false, label: false, color: false },
  };
  if (c.italic) line.labelItalic = true;
  if (c.underline) line.labelUnderline = true;
  if (c.offset) {
    line.labelOffsetXPt = c.offset.x;
    line.labelOffsetYPt = 0 - c.offset.y;
  }
  if (c.widthPt !== undefined) line.labelWidthPt = c.widthPt;
  if (c.minHeightPt !== undefined) line.labelMinHeightPt = c.minHeightPt;
  if (c.align !== "left") line.labelAlign = c.align;
  const cont = mark.contCaption;
  if (cont?.offsetXPt !== undefined) line.secondaryOffsetXPt = cont.offsetXPt;
  if (cont?.gapPt !== undefined) line.secondaryGapPt = cont.gapPt;
  if (cont?.widthPt !== undefined) line.secondaryWidthPt = cont.widthPt;
  if (cont?.minHeightPt !== undefined) line.secondaryMinHeightPt = cont.minHeightPt;
  if (cont?.align) line.secondaryAlign = cont.align;
  if (mark.marginContinuation) line.marginContinuation = mark.marginContinuation;
  return line;
}

export function legacyText(mark: V2.TextMark, project: V2.Project): TextAnnotation {
  const size = pageSize(project, mark.page);
  const linked = findShot(project, mark.shotId);
  const text: TextAnnotation = {
    id: mark.id,
    kind: "text",
    page: mark.page,
    x: mark.x / size.widthPt,
    y: mark.y / size.heightPt,
    text: mark.text ?? "",
    color: mark.color ?? linked?.shot.color ?? "#111111",
    fontSize: mark.style.sizePt,
    fontFamily: mark.style.font,
    labelBold: mark.style.bold,
  };
  if (mark.style.italic) text.labelItalic = true;
  if (mark.style.underline) text.labelUnderline = true;
  if (mark.style.align !== "left") text.align = mark.style.align;
  if (mark.widthPt !== undefined) text.widthPt = mark.widthPt;
  if (mark.minHeightPt !== undefined) text.minHeightPt = mark.minHeightPt;
  if (!mark.show) text.showText = false;
  if (linked) {
    text.shotId = mark.shotId;
    text.followShot = mark.text === undefined;
    text.locks = { shotId: true, color: mark.color === undefined };
    if (mark.text === undefined && mark.own && Object.keys(mark.own).length > 0) {
      text.displayLabel = shotCaption(project, linked, mark.own);
    }
  }
  return text;
}

function legacyDefaultLine(d: V2.LineDefaults): LineDefaults {
  return {
    stroke: legacyStroke(d.stroke.pattern),
    widthPt: d.stroke.widthPt,
    fontFamily: d.caption.font,
    fontSizePt: d.caption.sizePt,
    labelBold: d.caption.bold,
    start: legacyEnding(d.start),
    end: legacyEnding(d.end),
  };
}

type SceneEntry = { number: string; settings: V2.ProjectSettings; out: Scene };
type MarkEntry = {
  size: V2.ScriptPage;
  /** The linked shot's scene, which holds everything its caption is made of but the number. */
  scene: V2.Scene | undefined;
  number: string | undefined;
  settings: V2.ProjectSettings;
  out: Annotation;
};
const sceneCache = new WeakMap<V2.Scene, SceneEntry>();
const markCache = new WeakMap<V2.Mark, MarkEntry>();
let lastScenes: { from: V2.Scene[]; settings: V2.ProjectSettings; out: Scene[] } | null = null;

/** The project as the page draws it. Shapes and images are drawn from the project itself and are left out. */
export function toLegacyProject(project: V2.Project): Project {
  const s = project.settings;
  const numbers = sceneNumbers(project);

  if (lastScenes?.from !== project.scenes || lastScenes.settings !== s) {
    const out = project.scenes.map((scene, sceneIndex) => {
      const number = numbers[sceneIndex]!;
      const hit = sceneCache.get(scene);
      if (hit && hit.number === number && hit.settings === s) return hit.out;
      const shots = scene.shots.map((shot, shotIndex) => ({
        id: shot.id,
        color: shot.color,
        visible: shot.visible,
        caption: shotCaption(project, { scene, shot, sceneIndex, shotIndex }),
      }));
      const out = { id: scene.id, visible: scene.visible, shots };
      sceneCache.set(scene, { number, settings: s, out });
      return out;
    });
    lastScenes = { from: project.scenes, settings: s, out };
  }

  const shotPlace = new Map<string, { scene: V2.Scene; number: string }>();
  project.scenes.forEach((scene, i) => {
    for (const shot of scene.shots) shotPlace.set(shot.id, { scene, number: numbers[i]! });
  });

  const annotations: Annotation[] = [];
  for (const mark of project.marks) {
    if (mark.kind !== "line" && mark.kind !== "text") continue;
    const size = pageSize(project, mark.page);
    const { scene, number } = shotPlace.get(mark.shotId ?? "") ?? {};
    const hit = markCache.get(mark);
    if (hit && hit.size === size && hit.scene === scene && hit.number === number && hit.settings === s) {
      annotations.push(hit.out);
      continue;
    }
    const out = mark.kind === "line" ? legacyLine(mark, project) : legacyText(mark, project);
    markCache.set(mark, { size, scene, number, settings: s, out });
    annotations.push(out);
  }

  return {
    defaultShotColor: s.general.newShotColor,
    inheritLineFromPrevious: s.drawing.newLineCopiesPrevious,
    labelOffsetXPt: s.captions.offsetAcrossPt,
    labelOffsetYPt: s.captions.offsetAbovePt,
    labelSecondaryGapPt: s.captions.contGapPt,
    defaultLine: legacyDefaultLine(s.markDefaults.line),
    scenes: lastScenes.out,
    annotations,
  };
}

/* ---------- drawing shapes → version 2 ---------- */

/** Keeps a version 2 key the old screens cannot show (a new pattern or ending) unless they changed it. */
function keepUnlessChanged<T>(base: string | undefined, shown: (key: string) => T, next: T, fresh: string): string {
  return base !== undefined && shown(base) === next ? base : fresh;
}

/** An old-shape line as a version 2 mark. `base` is the mark it replaces, if any. */
export function lineToV2(line: LineAnnotation, project: V2.Project, base?: V2.LineMark): V2.LineMark {
  const raw = line as unknown as Record<string, unknown>;
  const mark = lineFromV1(raw, v1MarkContext(project, true));
  if (!mark) throw new Error("Line has no points");
  if (!base) return mark;

  mark.stroke.pattern = keepUnlessChanged(base.stroke.pattern, legacyStroke, line.style.stroke, mark.stroke.pattern);
  if (base.stroke.patternSizePct !== undefined) mark.stroke.patternSizePct = base.stroke.patternSizePct;
  if (base.stroke.lengthPct !== undefined) mark.stroke.lengthPct = base.stroke.lengthPct;
  if (base.stroke.gapPct !== undefined) mark.stroke.gapPct = base.stroke.gapPct;
  if (base.stroke.amplitudePct !== undefined) mark.stroke.amplitudePct = base.stroke.amplitudePct;
  if (base.stroke.waveSide !== undefined) mark.stroke.waveSide = base.stroke.waveSide;
  mark.start.type = keepUnlessChanged(base.start.type, (k) => legacyEnding({ ...base.start, type: k }).cap, line.style.start.cap, mark.start.type);
  mark.end.type = keepUnlessChanged(base.end.type, (k) => legacyEnding({ ...base.end, type: k }).cap, line.style.end.cap, mark.end.type);
  if (base.segments && base.segments.length === mark.points.length - 1) mark.segments = base.segments;
  if (base.mid) mark.mid = structuredClone(base.mid);
  if (base.outline) mark.outline = base.outline;
  if (base.caption.outline) mark.caption.outline = base.caption.outline;
  if (base.own) mark.own = structuredClone(base.own);
  if (base.level) mark.level = base.level;
  if (base.smooth) mark.smooth = true;
  if (base.locked) mark.locked = true;
  return mark;
}

export function textToV2(text: TextAnnotation, project: V2.Project, base?: V2.TextMark): V2.TextMark {
  const mark = textFromV1(text as unknown as Record<string, unknown>, v1MarkContext(project, true));
  if (base?.outline) mark.outline = base.outline;
  if (base?.own) mark.own = structuredClone(base.own);
  if (base?.level) mark.level = base.level;
  if (base?.locked) mark.locked = true;
  return mark;
}
