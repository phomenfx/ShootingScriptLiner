/** Reads the marks of a project file: lines, notes, shapes and images. */
import {
  DEFAULT_NOTE_COLOR,
} from "../model/defaults";
import type {
  Caption,
  ContCaption,
  ImageMark,
  LineMark,
  Mark,
  PathPoint,
  PlanDefaults,
  PlanInfo,
  Point,
  ProjectSettings,
  ShapeMark,
  TextMark,
  TextStyle,
} from "../model/types";
import { isPlanKind, MAX_CONE_DEGREES } from "../lib/planItems";
import { LIGHT_TYPES } from "../lib/planLights";
import { type Raw, Skip, align, bool, isRecord, need, nonEmpty, num, optString, readEnding, readFill, readMarkOwn, readOutline, readPathPoint, readPlanTextStyle, readPoint, readStroke, readTextStyle, readTune } from "./readValues";

export type MarkContext = { settings: ProjectSettings; shotIds: Set<string>; assetIds: Set<string> };

function readPage(raw: Raw): number {
  const page = num(raw.page);
  if (page === undefined || page < 1) throw new Skip("it has no page number");
  return Math.floor(page);
}

function readCaption(raw: unknown, fallback: TextStyle): Caption {
  const r = isRecord(raw) ? raw : {};
  const caption: Caption = { show: bool(r.show, true), ...readTextStyle(r, fallback) };
  const text = optString(r.text);
  const offset = readPoint(r.offset);
  const widthPt = num(r.widthPt);
  const minHeightPt = num(r.minHeightPt);
  const outline = readOutline(r.outline);
  if (text !== undefined) caption.text = text;
  if (offset) caption.offset = offset;
  if (widthPt !== undefined) caption.widthPt = widthPt;
  if (minHeightPt !== undefined) caption.minHeightPt = minHeightPt;
  if (outline) caption.outline = outline;
  return caption;
}

function readContCaption(raw: unknown): ContCaption | undefined {
  if (!isRecord(raw)) return undefined;
  const cont: ContCaption = {};
  for (const key of ["offsetXPt", "gapPt", "widthPt", "minHeightPt"] as const) {
    const value = num(raw[key]);
    if (value !== undefined) cont[key] = value;
  }
  const a = align(raw.align);
  if (a) cont.align = a;
  return Object.keys(cont).length > 0 ? cont : undefined;
}

/** A link to a shot that is gone is dropped. The caller makes sure the mark still has a color. */
function readShotLink(raw: Raw, ctx: MarkContext, notes: string[], what: string): string | undefined {
  const shotId = nonEmpty(raw.shotId);
  if (!shotId) return undefined;
  if (ctx.shotIds.has(shotId)) return shotId;
  notes.push(`${what} was linked to a shot that no longer exists, so it was unlinked.`);
  return undefined;
}

function readLine(raw: Raw, ctx: MarkContext, notes: string[], what: string): LineMark {
  const defaults = ctx.settings.markDefaults.line;
  const points = (Array.isArray(raw.points) ? raw.points : []).map(readPoint);
  if (points.length < 2 || points.some((p) => !p)) throw new Skip("its points are missing or broken");
  const line: LineMark = {
    id: need(nonEmpty(raw.id), "it has no id"),
    kind: "line",
    page: readPage(raw),
    points: points as Point[],
    stroke: readStroke(raw.stroke, defaults.stroke),
    start: readEnding(raw.start, defaults.start),
    end: readEnding(raw.end, defaults.end),
    caption: readCaption(raw.caption, defaults.caption),
  };
  if (raw.smooth === true) line.smooth = true;
  if (isRecord(raw.mid)) {
    const mid = readEnding(raw.mid, { type: "none", sizePct: 100, filled: true });
    if (mid.type !== "none") line.mid = mid;
  }
  const shotId = readShotLink(raw, ctx, notes, what);
  const color = nonEmpty(raw.color);
  if (shotId) {
    line.shotId = shotId;
    const own = readMarkOwn(raw.own);
    if (own) line.own = own;
  }
  if (color) line.color = color;
  else if (!shotId) line.color = ctx.settings.general.newShotColor;
  if (Array.isArray(raw.segments)) {
    line.segments = raw.segments.slice(0, line.points.length - 1).map((segment) => {
      if (!isRecord(segment)) return null;
      const pattern = nonEmpty(segment.pattern);
      const widthPt = num(segment.widthPt);
      const style = { ...readTune(segment), ...(pattern ? { pattern } : {}), ...(widthPt !== undefined ? { widthPt } : {}) };
      return Object.keys(style).length > 0 ? style : null;
    });
  }
  const outline = readOutline(raw.outline);
  const cont = readContCaption(raw.contCaption);
  if (outline) line.outline = outline;
  if (cont) line.contCaption = cont;
  if (raw.marginContinuation === "top" || raw.marginContinuation === "bottom") {
    line.marginContinuation = raw.marginContinuation;
  }
  return line;
}

function readText(raw: Raw, ctx: MarkContext, notes: string[], what: string): TextMark {
  const defaults = ctx.settings.markDefaults.text;
  const note: TextMark = {
    id: need(nonEmpty(raw.id), "it has no id"),
    kind: "text",
    page: readPage(raw),
    x: need(num(raw.x), "it has no position"),
    y: need(num(raw.y), "it has no position"),
    show: bool(raw.show, true),
    style: readTextStyle(raw.style, defaults.style),
  };
  const shotId = readShotLink(raw, ctx, notes, what);
  const text = optString(raw.text);
  const color = nonEmpty(raw.color);
  if (shotId) {
    note.shotId = shotId;
    const own = readMarkOwn(raw.own);
    if (own) note.own = own;
  }
  if (text !== undefined) note.text = text;
  else if (!shotId) note.text = "";
  if (color) note.color = color;
  else if (!shotId) note.color = defaults.color || DEFAULT_NOTE_COLOR;
  const widthPt = num(raw.widthPt);
  const minHeightPt = num(raw.minHeightPt);
  const outline = readOutline(raw.outline);
  if (widthPt !== undefined) note.widthPt = widthPt;
  if (minHeightPt !== undefined) note.minHeightPt = minHeightPt;
  if (outline) note.outline = outline;
  return note;
}

function readShape(raw: Raw, ctx: MarkContext, notes: string[], what: string): ShapeMark {
  const shape: ShapeMark = {
    id: need(nonEmpty(raw.id), "it has no id"),
    kind: "shape",
    page: readPage(raw),
    shape: need(nonEmpty(raw.shape), "it has no shape type"),
    x: need(num(raw.x), "it has no position"),
    y: need(num(raw.y), "it has no position"),
    widthPt: need(num(raw.widthPt), "it has no size"),
    heightPt: need(num(raw.heightPt), "it has no size"),
    rotation: num(raw.rotation) ?? 0,
  };
  const shotId = readShotLink(raw, ctx, notes, what);
  const color = nonEmpty(raw.color);
  if (shotId) shape.shotId = shotId;
  if (color) shape.color = color;
  else if (!shotId) shape.color = ctx.settings.general.newShotColor;
  for (const key of ["sides", "points", "innerDepthPct"] as const) {
    const value = num(raw[key]);
    if (value !== undefined) shape[key] = value;
  }
  const stamp = nonEmpty(raw.stamp);
  if (stamp) shape.stamp = stamp;
  if (isRecord(raw.path) && Array.isArray(raw.path.points)) {
    const points = raw.path.points.map(readPathPoint).filter((p): p is PathPoint => !!p);
    if (points.length >= 2) shape.path = { points, closed: raw.path.closed === true, ...(raw.path.smooth === true ? { smooth: true } : {}) };
  }
  if (isRecord(raw.stroke)) shape.stroke = readStroke(raw.stroke, { pattern: "straight", widthPt: 2 });
  const fill = readFill(raw.fill);
  if (fill) shape.fill = fill;
  const outline = readOutline(raw.outline);
  if (outline) shape.outline = outline;
  if (isPlanKind(shape.shape)) shape.plan = readPlanInfo(isRecord(raw.plan) ? raw.plan : {});
  return shape;
}

/** What new floor plan items of a kind start with. */
export function readPlanDefaults(raw: Raw): PlanDefaults {
  const { textColor, textStyle, coneOpacityPct, noFill, sides } = readPlanInfo(raw);
  const usual = {
    color: nonEmpty(raw.color),
    stroke: isRecord(raw.stroke) ? readStroke(raw.stroke, { pattern: "straight", widthPt: 2 }) : undefined,
    fill: readFill(raw.fill),
    outline: readOutline(raw.outline),
    textColor,
    textStyle,
    coneOpacityPct,
    noFill,
    sides,
  };
  return Object.fromEntries(Object.entries(usual).filter(([, value]) => value !== undefined));
}

function readPlanInfo(raw: Raw): PlanInfo {
  const plan: PlanInfo = {};
  for (const key of ["label", "notes"] as const) {
    const text = nonEmpty(raw[key]);
    if (text) plan[key] = text;
  }
  // Older projects had one field for both, with anything typed in it.
  const type = nonEmpty(raw.light);
  const picked = LIGHT_TYPES.find((one) => one === type);
  if (picked) plan.light = picked;
  const models = Array.isArray(raw.models) ? raw.models.map(nonEmpty).filter((one): one is string => !!one) : [];
  if (type && !picked) models.unshift(type);
  if (models.length > 0) plan.models = models;
  if (isRecord(raw.cone)) {
    const [angle, length, base] = [num(raw.cone.angle), num(raw.cone.length), num(raw.cone.base)];
    if (angle !== undefined && length !== undefined && length > 0) plan.cone = { angle: Math.max(1, Math.min(MAX_CONE_DEGREES, angle)), length, base: Math.max(0, base ?? 0) };
  }
  if (raw.modifier === "softbox" || raw.modifier === "octabox") plan.modifier = raw.modifier;
  if (raw.beam === "circle" || raw.beam === "none") plan.beam = raw.beam;
  const radius = num(raw.radius);
  if (radius !== undefined && radius > 0) plan.radius = radius;
  const coneOpacityPct = num(raw.coneOpacityPct);
  if (coneOpacityPct !== undefined) plan.coneOpacityPct = Math.max(0, Math.min(100, coneOpacityPct));
  const textColor = nonEmpty(raw.textColor);
  if (textColor) plan.textColor = textColor;
  const textStyle = readPlanTextStyle(raw.textStyle);
  if (textStyle) plan.textStyle = textStyle;
  if (isRecord(raw.caption)) {
    const [text, offset] = [optString(raw.caption.text), readPoint(raw.caption.offset)];
    const caption = { ...(raw.caption.hide === true ? { hide: true as const } : {}), ...(text !== undefined ? { text } : {}), ...(offset ? { offset } : {}) };
    if (Object.keys(caption).length > 0) plan.caption = caption;
  }
  const stops = (Array.isArray(raw.stops) ? raw.stops : []).flatMap((stop) => {
    const at = readPoint(stop);
    const rotation = isRecord(stop) ? num(stop.rotation) : undefined;
    return at ? [{ ...at, ...(rotation !== undefined ? { rotation } : {}) }] : [];
  });
  if (stops.length > 0) plan.stops = stops;
  if (isRecord(raw.ties)) {
    const [from, to] = [nonEmpty(raw.ties.from), nonEmpty(raw.ties.to)];
    if (from || to) plan.ties = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  }
  if (Array.isArray(raw.between)) {
    const [a, b] = raw.between.map(nonEmpty);
    if (a && b) plan.between = [a, b];
  }
  for (const key of ["round", "flip", "noFill", "sides"] as const) if (raw[key] === true) plan[key] = true;
  return plan;
}

function readImage(raw: Raw, ctx: MarkContext): ImageMark {
  const assetId = need(nonEmpty(raw.assetId), "it has no image file");
  if (!ctx.assetIds.has(assetId)) throw new Skip("its image file is not in the project");
  return {
    ...(raw.picture === "fill" || raw.picture === "fit" ? { picture: raw.picture } : {}),
    id: need(nonEmpty(raw.id), "it has no id"),
    kind: "image",
    page: readPage(raw),
    x: need(num(raw.x), "it has no position"),
    y: need(num(raw.y), "it has no position"),
    widthPt: need(num(raw.widthPt), "it has no size"),
    assetId,
  };
}

export function readMark(raw: unknown, ctx: MarkContext, notes: string[], what: string): Mark {
  if (!isRecord(raw)) throw new Skip("it is not a record");
  const mark = readMarkKind(raw, ctx, notes, what);
  if (raw.locked === true) mark.locked = true;
  const level = Math.round(num(raw.level) ?? 0);
  if (level !== 0) mark.level = level;
  const from = nonEmpty(raw.from);
  if (from) mark.from = from;
  return mark;
}

function readMarkKind(raw: Raw, ctx: MarkContext, notes: string[], what: string): Mark {
  switch (raw.kind) {
    case "line":
      return readLine(raw, ctx, notes, what);
    case "text":
      return readText(raw, ctx, notes, what);
    case "shape":
      return readShape(raw, ctx, notes, what);
    case "image":
      return readImage(raw, ctx);
    default:
      throw new Skip(`its kind "${String(raw.kind)}" is not known to this version of the app`);
  }
}

/* ---------- settings, script, assets ---------- */
