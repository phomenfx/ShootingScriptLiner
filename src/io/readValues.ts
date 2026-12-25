/** Reads single values of a project file, repairing what is damaged. */
import { SCENE_LISTS, SCENE_TEXTS, SHOT_LISTS, SHOT_TEXTS } from "../model/shotFields";
import type {
  Ending,
  MarkOwn,
  Outline,
  PatternTune,
  PathPoint,
  PlanTextStyle,
  Point,
  Project,
  Stroke,
  TextAlign,
  TextStyle,
} from "../model/types";
import { readCameras } from "./readScenes";

export type Raw = Record<string, unknown>;

export type ReadResult = { project: Project; notices: string[] };

export class ProjectReadError extends Error {}

/* ---------- small readers ---------- */

export function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function optString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
}

/** A list of tags. Plain text (as department notes were first kept) becomes tags, split at semicolons. */
export function tagList(value: unknown): string[] | undefined {
  return typeof value === "string" ? value.split(";").map((part) => part.trim()).filter(Boolean) : stringList(value);
}

export function align(value: unknown): TextAlign | undefined {
  return value === "left" || value === "center" || value === "right" ? value : undefined;
}

export class Skip extends Error {}

export function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Skip(what);
  return value;
}

/* ---------- pieces ---------- */

/** A path point, with its kind and handles when it has them. */
export function readPathPoint(raw: unknown): PathPoint | undefined {
  const point: PathPoint | undefined = readPoint(raw);
  if (!point || !isRecord(raw)) return undefined;
  const kind = (["corner", "smooth", "free", "auto"] as const).find((k) => k === raw.kind);
  if (kind) point.kind = kind;
  if (kind === "smooth" || kind === "free") {
    const into = readPoint(raw.in);
    const out = readPoint(raw.out);
    if (into) point.in = into;
    if (out) point.out = out;
  }
  return point;
}

export function readPoint(raw: unknown): Point | undefined {
  if (!isRecord(raw)) return undefined;
  const x = num(raw.x);
  const y = num(raw.y);
  return x === undefined || y === undefined ? undefined : { x, y };
}

export function readOutline(raw: unknown): Outline | undefined {
  if (!isRecord(raw)) return undefined;
  const widthPt = num(raw.widthPt);
  const color = nonEmpty(raw.color);
  if (widthPt === undefined || !color) return undefined;
  return { color, widthPt: Math.max(0.25, Math.min(6, widthPt)) };
}

export function readEnding(raw: unknown, fallback: Ending): Ending {
  if (!isRecord(raw)) return { ...fallback };
  return {
    type: nonEmpty(raw.type) ?? fallback.type,
    sizePct: num(raw.sizePct) ?? fallback.sizePct,
    filled: bool(raw.filled, fallback.filled),
  };
}

export function readStroke(raw: unknown, fallback: Stroke): Stroke {
  if (!isRecord(raw)) return { ...fallback };
  return {
    pattern: nonEmpty(raw.pattern) ?? fallback.pattern,
    widthPt: num(raw.widthPt) ?? fallback.widthPt,
    ...readTune(raw),
  };
}

export function readTune(raw: Raw): PatternTune {
  const tune: PatternTune = {};
  for (const key of ["patternSizePct", "lengthPct", "gapPct", "amplitudePct"] as const) {
    const value = num(raw[key]);
    if (value !== undefined) tune[key] = value;
  }
  if (raw.waveSide === "left" || raw.waveSide === "right") tune.waveSide = raw.waveSide;
  return tune;
}

export function readTextStyle(raw: unknown, fallback: TextStyle): TextStyle {
  const r = isRecord(raw) ? raw : {};
  return {
    font: nonEmpty(r.font) ?? fallback.font,
    sizePt: num(r.sizePt) ?? fallback.sizePt,
    bold: bool(r.bold, fallback.bold),
    italic: bool(r.italic, fallback.italic),
    underline: bool(r.underline, fallback.underline),
    align: align(r.align) ?? fallback.align,
  };
}

/** The text style of a floor plan item: only what isn't as usual. */
export function readPlanTextStyle(raw: unknown): PlanTextStyle | undefined {
  if (!isRecord(raw)) return undefined;
  const style: PlanTextStyle = {};
  const [font, sizePt, outline] = [nonEmpty(raw.font), num(raw.sizePt), readOutline(raw.outline)];
  if (font) style.font = font;
  if (sizePt !== undefined && sizePt > 0) style.sizePt = sizePt;
  for (const key of ["bold", "italic", "underline"] as const) if (typeof raw[key] === "boolean") style[key] = raw[key];
  if (outline) style.outline = outline;
  return Object.keys(style).length > 0 ? style : undefined;
}

export function readFill(raw: unknown): { color?: string; opacityPct: number } | undefined {
  if (!isRecord(raw)) return undefined;
  const color = nonEmpty(raw.color);
  return { opacityPct: num(raw.opacityPct) ?? 100, ...(color ? { color } : {}) };
}

export function readMarkOwn(value: unknown): MarkOwn | undefined {
  if (!isRecord(value)) return undefined;
  const own: MarkOwn = {};
  for (const key of ["type", "angle", "subject", "additionalInfo", "notes", "setup", "indicator", "location", "time", "fps", "sync", "date", ...SCENE_TEXTS, ...SHOT_TEXTS] as const) {
    if (typeof value[key] === "string") own[key] = value[key];
  }
  for (const key of ["cast", "tags", "movement", "system", "audio", ...SCENE_LISTS, ...SHOT_LISTS] as const) {
    const list = tagList(value[key]);
    if (list) own[key] = list;
  }
  const cameras = readCameras(value.cameras);
  if (cameras) own.cameras = cameras;
  if (isRecord(value.print)) {
    const print: Record<string, boolean> = {};
    for (const [key, on] of Object.entries(value.print)) if (typeof on === "boolean") print[key] = on;
    if (Object.keys(print).length > 0) own.print = print;
  }
  return Object.keys(own).length > 0 ? own : undefined;
}
