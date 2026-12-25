/*
 * How floor plan items are drawn: `planParts` gives the figures and words of one,
 * back to front and in page points, for the page and for exports alike. Without
 * a line thickness, fill or outline of its own, an item has the usual look of its kind.
 */
import { DEFAULT_FONT } from "../model/defaults";
import type { Outline, ShapeMark, TextStyle } from "../model/types";
import type { Point } from "./geometry";
import { DISC_DEPTH, FLAT, LANTERN, OCTABOX, PERSON, SOFTBOX, STAND, V_FLAT, type GearArt, type Outline2D } from "./planArt";
import { ACTOR_REACH, coneOf, halfFar, positionsOf, radiusOf, reachToward, type PlanKind } from "./planItems";
import { facedWith, lightCaption, lightLook, lightText, type LightLook } from "./planLights";
import { rotateAround, shapeCenter } from "./shapeGeometry";

export type PlanPart =
  /** `area`: what an item covers around it, such as a cone, and not the item itself. `bare`: its edges are drawn apart. */
  | { points: Point[]; closed?: boolean; fill?: string; opacity?: number; stroke?: string; widthPt?: number; dash?: number[]; area?: boolean; bare?: boolean }
  /** Text centered on a point. `label`: outlined along with the item. `caption`: its name or caption, which has a style of its own and can be moved. */
  | { text: string; at: Point; sizePt: number; bold?: boolean; color: string; halo?: Outline; label?: boolean; caption?: boolean; font?: string; italic?: boolean; underline?: boolean };

/** Where a wall's corners go when it meets other walls, along one side and then the other, and which of its ends stay open. */
export type WallEdges = { sides: [[Point, Point], [Point, Point]]; open: [boolean, boolean] };

export type PlanLook = { caption?: string; over?: boolean; edges?: WallEdges };

const PAPER = "#FFFFFF";
const SILVER = "#C9CED3";
const OVER_LINE = "#D32F2F";
export const CONE_OPACITY_PCT = 16;

/* ---------- colors and lines ---------- */

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
/** How far apart two colors are in lightness, from 1 (the same) to 21. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = channels(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl! + 0.05;
  };
  const [x, y] = [light(a), light(b)];
  return Math.max(x, y) / Math.min(x, y);
}
/** A color as it looks on paper at an opacity. */
const tint = (hex: string, opacity: number) => `#${channels(hex).map((v) => Math.round(255 + (v - 255) * opacity).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** Drawn as one filled figure, with a line around it only once its fill was changed. */
const isSolid = (shape: ShapeMark) => ["camera", "wall", "north"].includes(shape.shape);
export const hasFill = (shape: ShapeMark) => !["move", "axis", "stand"].includes(shape.shape);
/** Whether a line thickness shows on it. */
export const hasLine = (shape: ShapeMark) => !isSolid(shape) || !!shape.fill || (shape.shape === "camera" && (!!shape.plan?.sides || !!shape.plan?.stops?.length));
/** Whether something is written beside or on it, other than the letter on its symbol. */
export function hasLabel(shape: ShapeMark): boolean {
  const { label = "", caption } = shape.plan ?? {};
  if (shape.shape === "actor") return label.trim().length > 2;
  if (shape.shape === "light") return !!usualLightCaption(shape) || caption?.text !== undefined;
  return ["camera", "north"].includes(shape.shape) || (["furniture", "stand"].includes(shape.shape) && !!label.trim());
}

/** What is written under a light: its name, and what it is. */
export const usualLightCaption = (shape: ShapeMark): string => [shape.plan?.label, lightCaption(shape.plan ?? {})].filter(Boolean).join(" · ");

const LIGHT_LINES: Partial<Record<LightLook, number>> = { bulb: 2.25, sun: 2.25, panel: 2, softbox: 1.25, octabox: 1, tube: 1.5, flat: 1.25, vflat: 1.25, disc: 1.75, lantern: 1.25 };
const LINES: Partial<Record<PlanKind, number>> = { actor: 1.75, move: 2, door: 2.5, window: 1.25, stand: 1.75 };
const lookOf = (shape: ShapeMark) => lightLook(lightText(shape.plan), !shape.plan?.beam, shape.plan?.modifier);
const usualLine = (shape: ShapeMark) => (shape.shape === "light" ? (LIGHT_LINES[lookOf(shape)] ?? 2.5) : (LINES[shape.shape as PlanKind] ?? 1.5));
/** The thickness of its main lines. Thinner details keep their share of it. */
export const lineWidth = (shape: ShapeMark): number => shape.stroke?.widthPt ?? usualLine(shape);

/** Boards, flags and reflectors, which are filled as what they are faced with. */
const facing = (shape: ShapeMark) => (shape.shape === "light" && ["flat", "vflat", "disc"].includes(lookOf(shape)) ? facedWith(lightText(shape.plan)) : null);

/** What it is filled with: its own fill, or the usual one for its kind. */
export function planFill(shape: ShapeMark, color: string): { color: string; opacityPct: number } {
  const faced = facing(shape);
  const usual = isSolid(shape) || faced === "black" ? color : faced === "silver" ? SILVER : shape.shape === "furniture" ? tint(color, 0.12) : PAPER;
  return { color: shape.fill?.color ?? usual, opacityPct: Math.max(0, Math.min(100, shape.fill?.opacityPct ?? 100)) };
}

/** The color of what is written beside or on it. */
export const labelColor = (shape: ShapeMark, color: string): string => shape.plan?.textColor ?? (shape.shape === "light" ? "#6B5600" : shape.shape === "furniture" ? "#444444" : color);

/** How its name or caption is written: its own style over the usual for its kind. */
export function labelStyle(shape: ShapeMark): Omit<TextStyle, "align"> {
  const { outline: _outline, ...own } = shape.plan?.textStyle ?? {};
  return { font: DEFAULT_FONT, sizePt: shape.shape === "north" ? 13 : 11, bold: shape.shape !== "furniture", italic: false, underline: false, ...own };
}

/** The name or caption of an item where it stands first, if one is written. */
export const planCaption = (shape: ShapeMark, color: string, look: PlanLook) =>
  hasLabel(shape) ? (planParts(shape, color, look).filter((part): part is Extract<PlanPart, { text: string }> => "text" in part && !!part.caption).at(-1) ?? null) : null;

/** A color to write in on a fill: the wanted one, unless it can't be told from the fill. */
const inkOn = (fill: string, wanted: string) => (contrast(fill, wanted) >= 1.7 ? wanted : contrast(fill, PAPER) > contrast(fill, "#222222") ? PAPER : "#222222");

/* ---------- figures ---------- */

const ring = (c: Point, r: number, steps = 40): Point[] => Array.from({ length: steps }, (_, i) => ({ x: c.x + Math.cos((i / steps) * Math.PI * 2) * r, y: c.y + Math.sin((i / steps) * Math.PI * 2) * r }));

/** A dashed arrow from one point to another, stopping short of both by some points. */
function arrow(a: Point, b: Point, color: string, from: number, to: number, widthPt = 2): PlanPart[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d <= from + to) return [];
  const u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  const head = Math.min(6 + widthPt * 2, d - from - to);
  const tip = { x: b.x - u.x * to, y: b.y - u.y * to };
  const neck = { x: tip.x - u.x * head, y: tip.y - u.y * head };
  const wing = head * 0.45;
  return [
    { points: [{ x: a.x + u.x * from, y: a.y + u.y * from }, neck], stroke: color, widthPt, dash: [6, 4] },
    { points: [tip, { x: neck.x - u.y * wing, y: neck.y + u.x * wing }, { x: neck.x + u.y * wing, y: neck.y - u.x * wing }], closed: true, fill: color },
  ];
}

type Fill = { fill?: string; opacity?: number };

/** A light bulb, 20 units tall. It has no front, so it is always upright. */
function bulb(c: Point, unit: number, color: string, body: Fill): PlanPart[] {
  const at = (x: number, y: number) => ({ x: c.x + x * unit, y: c.y + y * unit });
  // The glass, from its lower left over the top to its lower right, then down to the socket.
  const glass = Array.from({ length: 25 }, (_, i) => ((130 + (i / 24) * 280) * Math.PI) / 180).map((a) => at(Math.cos(a) * 6.5, -3.5 + Math.sin(a) * 6.5));
  return [
    { points: [...glass, at(3, 3.5), at(3, 6.5), at(-3, 6.5), at(-3, 3.5)], closed: true, ...body, stroke: color, widthPt: 2.25 },
    { points: [at(-3, 3.5), at(3, 3.5)], stroke: color, widthPt: 1.5 },
    { points: [at(-1.8, 9.5), at(1.8, 9.5)], stroke: color, widthPt: 2.25 },
  ];
}

/** The sun: a disk with rays around it. */
function sun(c: Point, r: number, color: string, body: Fill): PlanPart[] {
  const rays = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).map((a) => [0.7, 1].map((k) => ({ x: c.x + Math.cos(a) * r * k, y: c.y + Math.sin(a) * r * k })));
  return [{ points: ring(c, r * 0.48), closed: true, ...body, stroke: color, widthPt: 2.25 }, ...rays.map((points) => ({ points, stroke: color, widthPt: 2 }))];
}

/** A lantern, hanging: it has no front, so it is always upright. */
function lantern(c: Point, r: number, color: string, body: Fill, solid: string): PlanPart[] {
  const at = (points: Outline2D) => points.map(([x, y]) => ({ x: c.x + x * r, y: c.y + y * r }));
  return [{ points: at(LANTERN.body), closed: true, ...body, stroke: color, widthPt: 1.25 }, ...LANTERN.ribs.map((rib) => ({ points: at(rib), closed: true, fill: solid }))];
}

/**
 * A light seen from above, with its front at the top: `at` places a point given
 * in halves of its width and depth. `solid` fills what is dark on it.
 */
function lightParts(shape: ShapeMark, at: (x: number, y: number) => Point, color: string, body: Fill, solid: string): PlanPart[] {
  const c = shapeCenter(shape);
  const half = shape.heightPt / 2;
  const board = (...points: [number, number][]) => ({ points: points.map(([x, y]) => at(x, y)), closed: true, stroke: color });
  const flat = (x: number, y1: number, y2: number) => board([-x, y1], [x, y1], [x, y2], [-x, y2]);
  const ratio = shape.widthPt / shape.heightPt;
  /** Its front is where the cone starts. Without a cone it is in the middle. */
  const front = (depth: number) => (coneOf(shape) ? -1 : (-depth * ratio) / 2);
  const gear = (art: GearArt, size: number, widthPt: number): PlanPart[] => {
    const place = (points: Outline2D) => points.map(([x, y]) => at(x * size, front(art.depth * size) + y * size * ratio));
    return [...art.back.map((points) => ({ points: place(points), closed: true, fill: solid, stroke: color, widthPt })), ...art.face.map((points) => ({ points: place(points), closed: true, ...body, stroke: color, widthPt }))];
  };
  switch (lookOf(shape)) {
    case "bulb":
      return bulb(c, half / 10, color, body);
    case "sun":
      return sun(c, half, color, body);
    case "lantern":
      return lantern(c, half * 1.15, color, body, solid);
    case "panel":
      // On a pole, with its panes across.
      return [
        { points: [at(0, -0.3), at(0, 0.55)], stroke: color, widthPt: 1.5 },
        { points: ring(at(0, 0.55), half * 0.2, 16), closed: true, fill: color },
        { ...flat(1.1, -1, -0.3), ...body, widthPt: 2 },
        ...[-0.55, 0, 0.55].map((x) => ({ points: [at(x, -1), at(x, -0.3)], stroke: color, widthPt: 1 })),
      ];
    case "softbox":
      return gear(SOFTBOX, 1.35, 1.25);
    case "octabox":
      return gear(OCTABOX, 1.35, 1);
    case "flat":
      return gear(FLAT, 1.35, 1.25);
    case "vflat":
      return gear(V_FLAT, 1.25, 1.25);
    case "disc": {
      const [size, deep] = [1.3, DISC_DEPTH * 1.3 * ratio];
      return [{ points: ring({ x: 0, y: 0 }, 1).map((p) => at(p.x * size, front(DISC_DEPTH * 2 * size) + deep + p.y * deep)), closed: true, ...body, stroke: color, widthPt: 1.75 }];
    }
    case "tube":
      return [{ ...flat(1.35, -1, -0.62), ...body, widthPt: 1.5 }, ...[-1, 1].map((side) => ({ ...board([side * 1.35, -1], [side * 1.1, -1], [side * 1.1, -0.62], [side * 1.35, -0.62]), fill: color, widthPt: 1.5 }))];
    default:
      return [{ ...board([-1, -1], [1, -1], [0.5, 0.1], [0.5, 1], [-0.5, 1], [-0.5, 0.1]), ...body, widthPt: 2.5 }];
  }
}

/** Parts of an item where it goes next: dashed outlines, and half as much of what it sees or lights. */
const asLater = (parts: PlanPart[]): PlanPart[] =>
  parts.map((part) => {
    if ("text" in part) return part;
    if (part.area && part.opacity !== undefined) return { ...part, opacity: part.opacity / 2 };
    return part.stroke && !part.dash ? { ...part, dash: [4, 3] } : part;
  });

/** The parts with an outline under them: every line and edge again, wider. What an item covers around it has none. */
function withHalo(parts: PlanPart[], halo: Outline | undefined): PlanPart[] {
  if (!halo || halo.widthPt <= 0) return parts;
  const under = parts.flatMap((part): PlanPart[] =>
    "text" in part || part.area || part.bare ? [] : [{ points: part.points, closed: part.closed, stroke: halo.color, widthPt: (part.stroke ? (part.widthPt ?? 1) : 0) + halo.widthPt * 2, ...(part.dash ? { dash: part.dash } : {}) }]
  );
  const [areas, rest] = [parts.filter((part) => "area" in part && part.area), parts.filter((part) => !("area" in part && part.area))];
  return [...areas, ...under, ...rest.map((part) => ("text" in part && part.label ? { ...part, halo } : part))];
}

/** How an item is drawn, back to front. `caption` goes under a camera; `over` marks one that crosses a 180° line. */
export function planParts(shape: ShapeMark, color: string, look: PlanLook = {}): PlanPart[] {
  const spots = positionsOf(shape);
  if (spots.length === 1) return withHalo(itemParts(shape, color, look), shape.outline);
  const width = (2 * lineWidth(shape)) / usualLine(shape);
  const arrows = spots.slice(1).flatMap((spot, i) => {
    const [a, b] = [shapeCenter(spots[i]!), shapeCenter(spot)];
    return arrow(a, b, color, reachToward(spots[i]!, b) + 2, reachToward(spot, a) + 3, width);
  });
  const later = spots.slice(1).map((spot, i) => withHalo(asLater(itemParts(spot, color, { number: i + 2 })), shape.outline));
  return [...withHalo(arrows, shape.outline), ...later.reverse().flat(), ...withHalo(itemParts(shape, color, { ...look, number: 1 }), shape.outline)];
}

/** An item at one of its positions, numbered when there are several. */
function itemParts(shape: ShapeMark, color: string, { caption, over, number, edges }: PlanLook & { number?: number }): PlanPart[] {
  const c = shapeCenter(shape);
  const [w, h] = [shape.widthPt / 2, shape.heightPt / 2];
  const at = (x: number, y: number) => rotateAround(c, { x, y }, shape.rotation);
  const box = (x1: number, y1: number, x2: number, y2: number) => [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)];
  const plan = shape.plan ?? {};
  const cone = coneOf(shape);
  const parts: PlanPart[] = [];
  /** A thickness from the usual look, thicker or thinner along with the item's lines. */
  const wide = (pt: number) => (pt * lineWidth(shape)) / usualLine(shape);
  const own = planFill(shape, color);
  // Where it goes next, a figure that is usually solid is hollow.
  const hollow = !shape.fill && isSolid(shape) && (number ?? 1) > 1;
  const fill = hollow ? PAPER : own.color;
  const body: Fill = own.opacityPct === 0 ? {} : { fill, ...(own.opacityPct < 100 ? { opacity: own.opacityPct / 100 } : {}) };
  const edge = shape.fill || hollow ? { stroke: color, widthPt: wide(1.5) } : {};
  /** What is dark on a drawing: light where the item goes next. */
  const solid = (number ?? 1) > 1 ? PAPER : color;
  const inside = (wanted: string) => (own.opacityPct < 50 ? color : inkOn(fill, hollow ? color : wanted));
  const area = { area: true, opacity: (plan.coneOpacityPct ?? CONE_OPACITY_PCT) / 100 };
  if (cone) {
    // Each side from where the cone starts to its far end. The ends stay open.
    const [left, right] = ([-1, 1] as const).map((side) => [at((side * cone.base) / 2, -h), at(side * halfFar(cone), -h - cone.length)]);
    if (!plan.noFill) parts.push({ points: [...left!, ...[...right!].reverse()], closed: true, fill: color, ...area });
    if (plan.sides) for (const points of [left!, right!]) parts.push({ points, stroke: color, widthPt: wide(1.5), area: true });
  }
  const words = labelStyle(shape);
  const first = (number ?? 1) === 1;
  const { hide, text: custom, offset } = (first && plan.caption) || {};
  const write = (text: string, at: Point, color: string) => {
    const halo = plan.textStyle?.outline;
    if (text) parts.push({ text, at: { x: at.x + (offset?.x ?? 0), y: at.y + (offset?.y ?? 0) }, ...words, color, ...(halo ? { halo } : {}), caption: true });
  };
  /** Below it and upright, however it is turned. Larger text starts at the same height. */
  const under = (text = "") => write(text, { x: c.x, y: c.y + Math.max(w, h) + 4.5 + words.sizePt / 2 }, labelColor(shape, color));
  switch (shape.shape as PlanKind) {
    case "camera":
      // The body, and the lens opening out at its front.
      parts.push({ points: [at(-w * 0.45, -h * 0.35), at(-w * 0.9, -h), at(w * 0.9, -h), at(w * 0.45, -h * 0.35), at(w, -h * 0.35), at(w, h), at(-w, h), at(-w, -h * 0.35)], closed: true, ...body, ...edge });
      // Beside it and upright, however the camera is turned.
      if (over) parts.push({ text: "!", at: { x: c.x + Math.max(w, h) + 7, y: c.y }, sizePt: 26, bold: true, color: OVER_LINE, label: true });
      if (plan.label || number) {
        const text = `${plan.label?.slice(0, 2) ?? ""}${number ?? ""}`;
        parts.push({ text, at: at(0, h * 0.32), sizePt: text.length > 2 ? 9 : 11, bold: true, color: inside(PAPER) });
      }
      if (!hide) under(custom ?? caption);
      break;
    case "actor": {
      const label = plan.label?.trim() ?? "";
      const short = label.length > 2 ? label.slice(0, 1).toUpperCase() : label;
      const text = `${short}${number ?? ""}`;
      // The head is a little larger than life, for the letter on it.
      const head = w * 0.57;
      const place = (points: Outline2D, k: number) => points.map(([x, y]) => at(x * k, y * k));
      for (const side of PERSON.shoulders) parts.push({ points: place(side, w * ACTOR_REACH), closed: true, fill: solid, stroke: color, widthPt: wide(0.75) });
      parts.push({ points: place(PERSON.nose, head / PERSON.head), closed: true, fill: solid, stroke: color, widthPt: wide(0.75) });
      parts.push({ points: ring(c, head), closed: true, ...body, stroke: color, widthPt: wide(1.75) });
      parts.push({ text, at: c, sizePt: [12, 9, 7][text.length - 1] ?? 6, bold: true, color: inside(color) });
      if (label.length > 2 && first && !hide) under(label);
      break;
    }
    case "light": {
      const radius = radiusOf(shape);
      if (radius && !plan.noFill) parts.push({ points: ring(c, radius, 72), closed: true, fill: color, ...area });
      if (radius && plan.sides) parts.push({ points: ring(c, radius, 72), closed: true, stroke: color, widthPt: wide(1.5), area: true });
      parts.push(...lightParts(shape, (x, y) => at(x * w, y * h), color, body, solid).map((part) => ("widthPt" in part ? { ...part, widthPt: wide(part.widthPt!) } : part)));
      under([number, first && !hide && (custom ?? usualLightCaption(shape))].filter(Boolean).join(" · "));
      break;
    }
    case "furniture": {
      const outline = plan.round ? ring({ x: 0, y: 0 }, 1, 60).map((p) => at(p.x * w, p.y * h)) : box(-w, -h, w, h);
      parts.push({ points: outline, closed: true, ...body, stroke: color, widthPt: wide(1.5) });
      const ink = labelColor(shape, color);
      // Moved off it, the name no longer has its fill behind it.
      write([!hide && plan.label, number].filter(Boolean).join(" "), c, plan.textColor || offset || own.opacityPct < 50 ? ink : inkOn(fill, ink));
      break;
    }
    case "stand":
      for (const bar of STAND) parts.push({ points: bar.map(([x, y]) => at(x * w, y * h)), stroke: color, widthPt: wide(1.75) });
      parts.push({ points: ring(c, w * 0.2, 16), closed: true, fill: color });
      if (!hide) under(plan.label);
      break;
    case "wall": {
      if (!edges) {
        // Half its thickness past each end, so walls that meet at a corner fill it.
        parts.push({ points: box(-w - h, -h, w + h, h), closed: true, ...body, ...edge });
        break;
      }
      const [[a, b], [d, e]] = edges.sides;
      parts.push({ points: [a, b, e, d], closed: true, ...body, bare: true });
      const lines = [[a, b], [d, e], ...(edges.open[0] ? [] : [[a, d]]), ...(edges.open[1] ? [] : [[b, e]])];
      // Without a fill of its own, its lines are there for the outline to go around.
      for (const points of lines) parts.push({ points, stroke: color, widthPt: shape.fill ? wide(1.5) : 0.25 });
      break;
    }
    case "window":
      parts.push({ points: box(-w, -h, w, h), closed: true, ...body, stroke: color, widthPt: wide(1.25) }, { points: [at(-w, 0), at(w, 0)], stroke: color, widthPt: wide(1.25) });
      break;
    case "door": {
      const way = plan.flip ? 1 : -1;
      const swing = Array.from({ length: 17 }, (_, i) => ((i / 16) * Math.PI) / 2).map((a) => at(-w + Math.cos(a) * w * 2, way * Math.sin(a) * w * 2));
      // The gap in the wall.
      if (body.fill) parts.push({ points: box(-w, -h - 1, w, h + 1), closed: true, ...body, area: true });
      parts.push({ points: swing, stroke: color, widthPt: wide(1), dash: [3, 3] }, { points: [at(-w, 0), swing[swing.length - 1]!], stroke: color, widthPt: wide(2.5) });
      break;
    }
    case "move":
      parts.push(...arrow(at(-w, 0), at(w, 0), color, 0, 0, wide(2)));
      break;
    case "axis":
      parts.push({ points: [at(-w, 0), at(w, 0)], stroke: color, widthPt: wide(1.5), dash: [10, 4, 2, 4] });
      break;
    case "north":
      parts.push({ points: [at(0, -h), at(w, h), at(0, h * 0.55), at(-w, h)], closed: true, ...body, ...edge });
      if (!hide) write("N", at(0, h + 2.5 + words.sizePt / 2), labelColor(shape, color));
      break;
  }
  return parts;
}
