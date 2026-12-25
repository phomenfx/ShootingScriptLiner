/*
 * What goes on a floor plan: cameras, actors, lights, furniture, walls, doors,
 * windows, moves, 180° lines and north arrows. Each is a shape mark with a box,
 * so moving, aligning, stacking and copying work as for any shape. `planParts`
 * says how one is drawn, in page points, for the page and for exports alike.
 */
import type { Mark, PlanInfo, PlanScale, ShapeMark, Sheet } from "../model/types";
import type { Point } from "./geometry";
import { newId } from "./ids";
import { hasFront, lightLook } from "./planLights";
import { sizeFactor } from "./planSizes";
import { rotateAround, shapeCenter, toLocal } from "./shapeGeometry";

export const PLAN_KINDS = ["camera", "actor", "light", "move", "axis", "wall", "door", "window", "furniture", "north"] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

/** What the plan toolbar offers: every item, and rooms, which come in as walls. */
export type PlanTool = PlanKind | "room";

export const isPlanKind = (kind: string): kind is PlanKind => (PLAN_KINDS as readonly string[]).includes(kind);

export const PLAN_NAMES: Record<PlanKind, string> = {
  camera: "Camera",
  actor: "Actor",
  light: "Light",
  move: "Movement",
  axis: "180° line",
  wall: "Wall",
  door: "Door",
  window: "Window",
  furniture: "Furniture",
  north: "North arrow",
};

/** Items drawn from one end to the other. The rest are placed with a click, furniture with a click or a drag. */
export const isTwoEnded = (kind: string): boolean => ["wall", "door", "window", "move", "axis"].includes(kind);

/** What an item is called in messages: "Table", "Actor B", "Wall". */
export function itemName(mark: Mark): string {
  if (mark.kind !== "shape") return mark.kind === "image" ? "Picture" : mark.kind === "text" ? "Note" : "Line";
  if (!isPlanKind(mark.shape)) return "Shape";
  const label = mark.plan?.label?.trim();
  if (!label) return PLAN_NAMES[mark.shape];
  if (mark.shape === "camera" || mark.shape === "actor") return label.length > 2 ? label : `${PLAN_NAMES[mark.shape]} ${label}`;
  return mark.shape === "light" ? `${label} light` : label;
}

type Look = { widthPt: number; heightPt: number; color: string; plan?: PlanInfo };

const LOOKS: Record<PlanKind, Look> = {
  camera: { widthPt: 24, heightPt: 32, color: "#1E88E5", plan: { cone: { angle: 40, length: 170, base: 0 } } },
  actor: { widthPt: 30, heightPt: 30, color: "#222222" },
  light: { widthPt: 28, heightPt: 24, color: "#E0A100", plan: { cone: { angle: 60, length: 110, base: 20 } } },
  move: { widthPt: 72, heightPt: 10, color: "#555555" },
  axis: { widthPt: 200, heightPt: 6, color: "#C77700" },
  wall: { widthPt: 160, heightPt: 8, color: "#333333" },
  door: { widthPt: 54, heightPt: 8, color: "#666666" },
  window: { widthPt: 100, heightPt: 8, color: "#3D7EA6" },
  furniture: { widthPt: 96, heightPt: 60, color: "#777777" },
  north: { widthPt: 22, heightPt: 34, color: "#333333" },
};

/** The next letter none of the items of this kind has: A, B… */
function nextLetter(marks: Mark[], kind: PlanKind): string {
  const used = new Set(marks.flatMap((mark) => (mark.kind === "shape" && mark.shape === kind ? (mark.plan?.label?.trim().toUpperCase() ?? []) : [])));
  let n = 0;
  while (used.has(letters(n))) n += 1;
  return letters(n);
}
const letters = (n: number): string => (n < 26 ? "" : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));

/** What has a real size, and so comes in to scale. The rest are symbols. */
const REAL_SIZE: PlanKind[] = ["wall", "door", "window", "furniture"];

/** A new item of a kind, centered on a point. `marks` is what the plan shows already. */
export function newPlanItem(kind: PlanKind, page: number, at: Point, marks: Mark[], scale?: PlanScale): ShapeMark {
  const { color, plan, ...usual } = LOOKS[kind];
  const k = REAL_SIZE.includes(kind) ? sizeFactor(scale) : 1;
  const [widthPt, heightPt] = [usual.widthPt * k, usual.heightPt * k];
  const info: PlanInfo = structuredClone(plan ?? {});
  if (kind === "camera" || kind === "actor") info.label = nextLetter(marks, kind);
  return { id: newId(), kind: "shape", page, shape: kind, x: at.x - widthPt / 2, y: at.y - heightPt / 2, widthPt, heightPt, rotation: 0, color, plan: info };
}

/* ---------- items with two ends ---------- */

export function endsOf(shape: ShapeMark): [Point, Point] {
  const c = shapeCenter(shape);
  return [rotateAround(c, { x: -shape.widthPt / 2, y: 0 }, shape.rotation), rotateAround(c, { x: shape.widthPt / 2, y: 0 }, shape.rotation)];
}

export function withEnds(shape: ShapeMark, a: Point, b: Point): ShapeMark {
  const widthPt = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  const rotation = ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 360;
  return { ...shape, x: (a.x + b.x) / 2 - widthPt / 2, y: (a.y + b.y) / 2 - shape.heightPt / 2, widthPt, rotation };
}

/** The end of a wall, door or window pulled onto a wall close by: onto its end first, and for openings anywhere along it. */
export function ontoWall(marks: Mark[], kind: string, p: Point, reachPt: number, skipId?: string): Point | null {
  if (kind !== "wall" && kind !== "door" && kind !== "window") return null;
  const walls = marks.flatMap((mark) => (mark.kind === "shape" && mark.shape === "wall" && mark.id !== skipId ? [endsOf(mark)] : []));
  const nearest = (points: Point[]) => points.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y) })).filter(({ d }) => d <= reachPt).sort((a, b) => a.d - b.d)[0]?.q ?? null;
  const end = nearest(walls.flat());
  if (end) return end;
  return nearest(
    walls.map(([a, b]) => {
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return { x: a.x + dx * t, y: a.y + dy * t };
    })
  );
}

/** A door or window centered on the wall it was put on and turned along it. It keeps the way it faced. */
export function alongWall(marks: Mark[], item: ShapeMark, p: Point, reachPt: number): ShapeMark {
  const wall = marks.find((mark): mark is ShapeMark => mark.kind === "shape" && mark.shape === "wall" && distanceTo(endsOf(mark), p) <= reachPt + mark.heightPt / 2);
  if (!wall) return item;
  const [a, b] = endsOf(wall);
  const long = Math.max(wall.widthPt, 1);
  const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long };
  const half = Math.min(item.widthPt, long) / 2;
  const along = Math.max(half, Math.min(long - half, (p.x - a.x) * u.x + (p.y - a.y) * u.y));
  const at = (t: number) => ({ x: a.x + u.x * t, y: a.y + u.y * t });
  const [from, to] = endsOf(item);
  const way = (to.x - from.x) * u.x + (to.y - from.y) * u.y < -1e-6 ? -1 : 1;
  return withEnds({ ...item, heightPt: wall.heightPt }, at(along - half * way), at(along + half * way));
}

function distanceTo([a, b]: [Point, Point], p: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Copies put on a plan: a camera or actor whose letter is taken there gets the next free one. */
export function relettered(copies: Mark[], there: Mark[]): Mark[] {
  const all = [...there];
  return copies.map((copy) => {
    let next = copy;
    if (copy.kind === "shape" && (copy.shape === "camera" || copy.shape === "actor") && /^[A-Z]{1,2}$/.test(copy.plan?.label ?? "")) {
      const taken = all.some((mark) => mark.kind === "shape" && mark.shape === copy.shape && mark.plan?.label === copy.plan!.label);
      if (taken) next = { ...copy, plan: { ...copy.plan, label: nextLetter(all, copy.shape) } };
    }
    all.push(next);
    return next;
  });
}

/* ---------- the 180° line ---------- */

const named = (marks: Mark[], label: string): ShapeMark | undefined =>
  marks.find((mark): mark is ShapeMark => mark.kind === "shape" && mark.shape === "actor" && mark.plan?.label?.trim().toLowerCase() === label.trim().toLowerCase());

/** The two actors a 180° line runs between, when both are on the plan and apart. */
export function lineActors(marks: Mark[], axis: ShapeMark): [ShapeMark, ShapeMark] | null {
  const between = axis.shape === "axis" ? axis.plan?.between : undefined;
  if (!between) return null;
  const [a, b] = [named(marks, between[0]), named(marks, between[1])];
  if (!a || !b || a === b) return null;
  const [p, q] = [shapeCenter(a), shapeCenter(b)];
  return Math.hypot(q.x - p.x, q.y - p.y) < 1 ? null : [a, b];
}

/** The part on the page of the endless line through two points. */
function acrossPage(a: Point, b: Point, page: Pick<Sheet, "widthPt" | "heightPt">): [Point, Point] {
  const d = { x: b.x - a.x, y: b.y - a.y };
  let [from, to] = [-Infinity, Infinity];
  for (const [start, step, size] of [[a.x, d.x, page.widthPt], [a.y, d.y, page.heightPt]] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start < 0 || start > size) return [a, b];
      continue;
    }
    const [t1, t2] = [-start / step, (size - start) / step];
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  if (!(from < to) || !Number.isFinite(from) || !Number.isFinite(to)) return [a, b];
  return [{ x: a.x + d.x * from, y: a.y + d.y * from }, { x: a.x + d.x * to, y: a.y + d.y * to }];
}

/** The marks with each 180° line where its two actors are, right across the page. */
export function followActors(marks: Mark[], page: Pick<Sheet, "widthPt" | "heightPt">): Mark[] {
  if (!marks.some((mark) => mark.kind === "shape" && mark.shape === "axis")) return marks;
  return marks.map((mark) => {
    const actors = mark.kind === "shape" ? lineActors(marks, mark) : null;
    return actors ? withEnds(mark as ShapeMark, ...acrossPage(shapeCenter(actors[0]), shapeCenter(actors[1]), page)) : mark;
  });
}

/** Which side of the line from a to b a point is on: 1, -1, or 0 when it is on the line. */
const sideOf = (a: Point, b: Point, p: Point): number => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));

/** The cameras on the wrong side of a 180° line. */
export function camerasOver(marks: Mark[]): Set<string> {
  const shapes = marks.filter((mark): mark is ShapeMark => mark.kind === "shape");
  const lines = shapes.filter((shape) => shape.shape === "axis").map((axis) => ({ ends: endsOf(axis), keep: axis.plan?.flip ? -1 : 1 }));
  return new Set(shapes.filter((shape) => shape.shape === "camera" && lines.some(({ ends, keep }) => sideOf(...ends, shapeCenter(shape)) === -keep)).map((camera) => camera.id));
}

/** A new 180° line set so the first camera is on the side to stay on. */
export function facingCamera(axis: ShapeMark, marks: Mark[]): ShapeMark {
  return camerasOver([...marks.filter((mark) => mark.kind === "shape" && mark.shape === "camera").slice(0, 1), axis]).size > 0 ? { ...axis, plan: { ...axis.plan, flip: !axis.plan?.flip } } : axis;
}

/* ---------- handles of the cone, the circle and the positions ---------- */

export type PlanHandle = { kind: "end"; index: 0 | 1 } | { kind: "cone"; side: -1 | 1 } | { kind: "base"; side: -1 | 1 } | { kind: "radius" } | { kind: "turn" };

export const MAX_CONE_DEGREES = 170;
export const coneOf = (shape: ShapeMark) => (shape.shape === "camera" || (shape.shape === "light" && !shape.plan?.beam) ? shape.plan?.cone : undefined);
/** Whether turning a light shows. */
export const lightTurns = (shape: ShapeMark): boolean => shape.shape === "light" && (!!coneOf(shape) || !shape.plan?.beam || hasFront(lightLook(shape.plan.light, false)));
const DEFAULT_RADIUS_PT = 80;
export const radiusOf = (shape: ShapeMark): number | undefined => (shape.shape === "light" && shape.plan?.beam === "circle" ? (shape.plan.radius ?? DEFAULT_RADIUS_PT) : undefined);
const halfFar = ({ angle, length, base }: NonNullable<PlanInfo["cone"]>) => base / 2 + Math.tan((Math.min(angle, MAX_CONE_DEGREES) * Math.PI) / 360) * length;

export function planHandles(shape: ShapeMark, turnGapPt: number): { handle: PlanHandle; at: Point }[] {
  if (isTwoEnded(shape.shape)) return endsOf(shape).map((at, i) => ({ handle: { kind: "end", index: i as 0 | 1 }, at }));
  const c = shapeCenter(shape);
  const place = (x: number, y: number) => rotateAround(c, { x, y }, shape.rotation);
  const front = -shape.heightPt / 2;
  const cone = coneOf(shape);
  const radius = radiusOf(shape);
  const out: { handle: PlanHandle; at: Point }[] = [];
  if (cone) {
    for (const side of [1, -1] as const) out.push({ handle: { kind: "cone", side }, at: place(side * halfFar(cone), front - cone.length) });
    // The base is held a little way out, so it can be reached when the cone starts as a point.
    for (const side of [1, -1] as const) out.push({ handle: { kind: "base", side }, at: place(side * (cone.base / 2 + turnGapPt / 2), front) });
  }
  if (radius) out.push({ handle: { kind: "radius" }, at: place(0, radius) }); // below: the action bar opens to the right
  if (shape.shape === "camera" || shape.shape === "north" || cone || (shape.plan?.beam && lightTurns(shape))) out.push({ handle: { kind: "turn" }, at: place(0, front - turnGapPt) });
  return out;
}

/** The item after dragging one of its handles to a point on the page. Turning is done as for any shape. */
export function dragPlanHandle(shape: ShapeMark, handle: PlanHandle, page: Point, turnGapPt: number): ShapeMark {
  if (handle.kind === "end") {
    const ends = endsOf(shape);
    ends[handle.index] = page;
    return withEnds(shape, ...ends);
  }
  const p = toLocal(shapeCenter(shape), page, shape.rotation);
  if (handle.kind === "radius") return { ...shape, plan: { ...shape.plan, radius: Math.max(10, Math.hypot(p.x, p.y)) } };
  const cone = coneOf(shape);
  if (!cone || handle.kind === "turn") return shape;
  const out = p.x * handle.side;
  if (handle.kind === "base") return { ...shape, plan: { ...shape.plan, cone: { ...cone, base: Math.max(0, (out - turnGapPt / 2) * 2) } } };
  const length = Math.max(10, -shape.heightPt / 2 - p.y);
  const angle = (Math.atan2(Math.max(0, out - cone.base / 2), length) * 360) / Math.PI;
  return { ...shape, plan: { ...shape.plan, cone: { ...cone, length, angle: Math.max(1, Math.min(MAX_CONE_DEGREES, angle)) } } };
}

/** Which of an actor's further positions is at a point, or -1. */
export const stopAt = (shape: ShapeMark, p: Point, marginPt: number): number =>
  shape.shape === "actor" ? (shape.plan?.stops ?? []).findIndex((stop) => Math.hypot(stop.x - p.x, stop.y - p.y) <= shape.widthPt / 2 + marginPt) : -1;

/** The actor with one more position, a little further on and inside the page. */
export function withNextStop(shape: ShapeMark, page: Pick<Sheet, "widthPt" | "heightPt">): ShapeMark {
  const stops = shape.plan?.stops ?? [];
  const last = stops[stops.length - 1] ?? shapeCenter(shape);
  const r = shape.widthPt / 2;
  const next = { x: last.x + 70, y: last.y + 40 };
  if (next.x > page.widthPt - r) next.x = last.x - 70;
  if (next.y > page.heightPt - r) next.y = last.y - 40;
  return { ...shape, plan: { ...shape.plan, stops: [...stops, next] } };
}

export function withoutLastStop(shape: ShapeMark): ShapeMark {
  const { stops = [], ...plan } = shape.plan ?? {};
  return { ...shape, plan: stops.length > 1 ? { ...plan, stops: stops.slice(0, -1) } : plan };
}

/* ---------- drawing ---------- */

export type PlanPart =
  | { points: Point[]; closed?: boolean; fill?: string; opacity?: number; stroke?: string; widthPt?: number; dash?: number[] }
  /** Text centered on a point. */
  | { text: string; at: Point; sizePt: number; bold?: boolean; color: string };

const PAPER = "#FFFFFF";
const OVER_LINE = "#E08A00";
const ring = (c: Point, r: number, steps = 40): Point[] => Array.from({ length: steps }, (_, i) => ({ x: c.x + Math.cos((i / steps) * Math.PI * 2) * r, y: c.y + Math.sin((i / steps) * Math.PI * 2) * r }));

/** A dashed arrow from one point to another, stopping short of both by some points. */
function arrow(a: Point, b: Point, color: string, from: number, to: number): PlanPart[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d <= from + to) return [];
  const u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  const head = Math.min(10, d - from - to);
  const tip = { x: b.x - u.x * to, y: b.y - u.y * to };
  const neck = { x: tip.x - u.x * head, y: tip.y - u.y * head };
  const wing = head * 0.45;
  return [
    { points: [{ x: a.x + u.x * from, y: a.y + u.y * from }, neck], stroke: color, widthPt: 2, dash: [6, 4] },
    { points: [tip, { x: neck.x - u.y * wing, y: neck.y + u.x * wing }, { x: neck.x + u.y * wing, y: neck.y - u.x * wing }], closed: true, fill: color },
  ];
}

/** A light bulb, 20 units tall. It has no front, so it is always upright. */
function bulb(c: Point, unit: number, color: string): PlanPart[] {
  const at = (x: number, y: number) => ({ x: c.x + x * unit, y: c.y + y * unit });
  // The glass, from its lower left over the top to its lower right, then down to the socket.
  const glass = Array.from({ length: 25 }, (_, i) => ((130 + (i / 24) * 280) * Math.PI) / 180).map((a) => at(Math.cos(a) * 6.5, -3.5 + Math.sin(a) * 6.5));
  return [
    { points: [...glass, at(3, 3.5), at(3, 6.5), at(-3, 6.5), at(-3, 3.5)], closed: true, fill: PAPER, stroke: color, widthPt: 2.25 },
    { points: [at(-3, 3.5), at(3, 3.5)], stroke: color, widthPt: 1.5 },
    { points: [at(-1.8, 9.5), at(1.8, 9.5)], stroke: color, widthPt: 2.25 },
  ];
}

/** The sun: a disk with rays around it. */
function sun(c: Point, r: number, color: string): PlanPart[] {
  const rays = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).map((a) => [0.7, 1].map((k) => ({ x: c.x + Math.cos(a) * r * k, y: c.y + Math.sin(a) * r * k })));
  return [{ points: ring(c, r * 0.48), closed: true, fill: PAPER, stroke: color, widthPt: 2.25 }, ...rays.map((points) => ({ points, stroke: color, widthPt: 2 }))];
}

/**
 * A light seen from above, with its front at the top: `at` places a point given
 * in halves of its width and depth. Flat ones stand on a pole behind them.
 */
function lightParts(shape: ShapeMark, at: (x: number, y: number) => Point, color: string): PlanPart[] {
  const c = shapeCenter(shape);
  const half = shape.heightPt / 2;
  const board = (...points: [number, number][]) => ({ points: points.map(([x, y]) => at(x, y)), closed: true, stroke: color });
  const flat = (x: number, y1: number, y2: number) => board([-x, y1], [x, y1], [x, y2], [-x, y2]);
  const pole = (from: number): PlanPart[] => [
    { points: [at(0, from), at(0, 0.55)], stroke: color, widthPt: 1.5 },
    { points: ring(at(0, 0.55), half * 0.2, 16), closed: true, fill: color },
  ];
  const look = lightLook(shape.plan?.light, !shape.plan?.beam);
  switch (look) {
    case "bulb":
      return bulb(c, half / 10, color);
    case "sun":
      return sun(c, half, color);
    case "panel":
      return [...pole(-0.3), { ...flat(1.1, -1, -0.3), fill: PAPER, widthPt: 2 }, ...[-0.55, 0, 0.55].map((x) => ({ points: [at(x, -1), at(x, -0.3)], stroke: color, widthPt: 1 }))];
    case "tube":
      return [{ ...flat(1.35, -1, -0.62), fill: PAPER, widthPt: 1.5 }, ...[-1, 1].map((side) => ({ ...board([side * 1.35, -1], [side * 1.1, -1], [side * 1.1, -0.62], [side * 1.35, -0.62]), fill: color, widthPt: 1.5 }))];
    case "bounce":
      return [...pole(-0.1), { ...board([-1.1, -1], [0, -0.45], [1.1, -1], [1.1, -0.65], [0, -0.1], [-1.1, -0.65]), fill: PAPER, widthPt: 1.5 }];
    case "flag":
      return [...pole(-0.65), { ...flat(1.1, -1, -0.65), fill: color, widthPt: 1 }];
    default:
      return [{ ...board([-1, -1], [1, -1], [0.5, 0.1], [0.5, 1], [-0.5, 1], [-0.5, 0.1]), fill: PAPER, widthPt: 2.5 }];
  }
}

/** How an item is drawn, back to front. `caption` goes under a camera; `over` marks one that crosses a 180° line. */
export function planParts(shape: ShapeMark, color: string, { caption, over }: { caption?: string; over?: boolean } = {}): PlanPart[] {
  const c = shapeCenter(shape);
  const [w, h] = [shape.widthPt / 2, shape.heightPt / 2];
  const at = (x: number, y: number) => rotateAround(c, { x, y }, shape.rotation);
  const box = (x1: number, y1: number, x2: number, y2: number) => [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)];
  const plan = shape.plan ?? {};
  const cone = coneOf(shape);
  const parts: PlanPart[] = [];
  if (cone) {
    // Each side from where the cone starts to its far end. The ends stay open.
    const [left, right] = ([-1, 1] as const).map((side) => [at((side * cone.base) / 2, -h), at(side * halfFar(cone), -h - cone.length)]);
    if (!plan.noFill) parts.push({ points: [...left!, ...[...right!].reverse()], closed: true, fill: color, opacity: 0.16 });
    if (plan.sides) for (const points of [left!, right!]) parts.push({ points, stroke: color, widthPt: 1.5 });
  }
  const under = (text: string | undefined, ink = color) => {
    if (text) parts.push({ text, at: { x: c.x, y: c.y + Math.max(w, h) + 10 }, sizePt: 11, bold: true, color: ink });
  };
  switch (shape.shape as PlanKind) {
    case "camera":
      parts.push({ points: [at(-w * 0.45, -h * 0.35), at(-w * 0.9, -h), at(w * 0.9, -h), at(w * 0.45, -h * 0.35)], closed: true, fill: color });
      parts.push({ points: box(-w, -h * 0.35, w, h), closed: true, fill: color });
      if (over) parts.push({ points: ring(c, Math.max(w, h) + 6), closed: true, stroke: OVER_LINE, widthPt: 3 });
      if (plan.label) parts.push({ text: plan.label.slice(0, 2), at: at(0, h * 0.32), sizePt: 11, bold: true, color: PAPER });
      under([caption, over ? "over the line" : ""].filter(Boolean).join(" · "), over ? "#A86400" : color);
      break;
    case "actor": {
      const label = plan.label?.trim() ?? "";
      const short = label.length > 2 ? label.slice(0, 1).toUpperCase() : label;
      const spots = [c, ...(plan.stops ?? [])];
      spots.slice(1).forEach((spot, i) => parts.push(...arrow(spots[i]!, spot, color, w + 2, w + 3)));
      [...spots.entries()].reverse().forEach(([i, spot]) => {
        parts.push({ points: ring(spot, w), closed: true, fill: PAPER, stroke: color, widthPt: 2, ...(i > 0 ? { dash: [4, 3] } : {}) });
        parts.push({ text: `${short}${spots.length > 1 ? i + 1 : ""}`, at: spot, sizePt: spots.length > 1 && short.length > 1 ? 11 : 13, bold: true, color });
      });
      if (label.length > 2) under(label);
      break;
    }
    case "light": {
      const radius = radiusOf(shape);
      if (radius && !plan.noFill) parts.push({ points: ring(c, radius, 72), closed: true, fill: color, opacity: 0.16 });
      if (radius && plan.sides) parts.push({ points: ring(c, radius, 72), closed: true, stroke: color, widthPt: 1.5 });
      parts.push(...lightParts(shape, (x, y) => at(x * w, y * h), color));
      under([plan.label, plan.light].filter(Boolean).join(" · "), "#6B5600");
      break;
    }
    case "furniture": {
      const outline = plan.round ? ring({ x: 0, y: 0 }, 1, 60).map((p) => at(p.x * w, p.y * h)) : box(-w, -h, w, h);
      parts.push({ points: outline, closed: true, fill: PAPER }, { points: outline, closed: true, fill: color, opacity: 0.12 }, { points: outline, closed: true, stroke: color, widthPt: 1.5 });
      if (plan.label) parts.push({ text: plan.label, at: c, sizePt: 11, color: "#444444" });
      break;
    }
    case "wall":
      // Half its thickness past each end, so walls that meet at a corner fill it.
      parts.push({ points: box(-w - h, -h, w + h, h), closed: true, fill: color });
      break;
    case "window":
      parts.push({ points: box(-w, -h, w, h), closed: true, fill: PAPER, stroke: color, widthPt: 1.25 }, { points: [at(-w, 0), at(w, 0)], stroke: color, widthPt: 1.25 });
      break;
    case "door": {
      const way = plan.flip ? 1 : -1;
      const swing = Array.from({ length: 17 }, (_, i) => ((i / 16) * Math.PI) / 2).map((a) => at(-w + Math.cos(a) * w * 2, way * Math.sin(a) * w * 2));
      parts.push({ points: box(-w, -h - 1, w, h + 1), closed: true, fill: PAPER });
      parts.push({ points: swing, stroke: color, widthPt: 1, dash: [3, 3] }, { points: [at(-w, 0), swing[swing.length - 1]!], stroke: color, widthPt: 2.5 });
      break;
    }
    case "move":
      parts.push(...arrow(at(-w, 0), at(w, 0), color, 0, 0));
      break;
    case "axis":
      parts.push({ points: [at(-w, 0), at(w, 0)], stroke: color, widthPt: 1.5, dash: [10, 4, 2, 4] });
      break;
    case "north":
      parts.push({ points: [at(0, -h), at(w, h), at(0, h * 0.55), at(-w, h)], closed: true, fill: color }, { text: "N", at: at(0, h + 9), sizePt: 13, bold: true, color });
      break;
  }
  return parts;
}

/** The side of a 180° line to stay on, as an area reaching across the page. */
export function goodSide(axis: ShapeMark, page: Pick<Sheet, "widthPt" | "heightPt">): Point[] {
  const c = shapeCenter(axis);
  const far = page.widthPt + page.heightPt;
  const at = (x: number, y: number) => rotateAround(c, { x, y }, axis.rotation);
  const y = axis.plan?.flip ? -far : far;
  return [at(-far, 0), at(far, 0), at(far, y), at(-far, y)];
}
