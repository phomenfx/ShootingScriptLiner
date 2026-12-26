/*
 * What goes on a floor plan: cameras, actors, lights, furniture, stands,
 * walls, doors, windows, moves, 180° lines and north arrows. Each is a shape mark with a box,
 * so moving, aligning, stacking and copying work as for any shape. How one is
 * drawn is in planDrawing.ts.
 */
import type { Mark, PlanInfo, PlanScale, ShapeMark, Sheet, Stop } from "../model/types";
import type { Point } from "./geometry";
import { newId } from "./ids";
import { hasFront, lightLook, lightText } from "./planLights";
import { sizeFactor } from "./planSizes";
import { distanceToSegment, hitsShape, rotateAround, shapeCenter, toLocal } from "./shapeGeometry";

export const PLAN_KINDS = ["camera", "actor", "light", "move", "axis", "wall", "door", "window", "furniture", "stand", "north"] as const;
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
  stand: "Stand",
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
  stand: { widthPt: 24, heightPt: 24, color: "#444444" },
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
  const wall = marks.find((mark): mark is ShapeMark => mark.kind === "shape" && mark.shape === "wall" && distanceToSegment(p, ...endsOf(mark)) <= reachPt + mark.heightPt / 2);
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

/** The marks with each 180° line where its two actors are, right across the page, and each arrow at the items it is tied to. */
export function followItems(marks: Mark[], page: Pick<Sheet, "widthPt" | "heightPt">): Mark[] {
  if (!marks.some((mark) => mark.kind === "shape" && (mark.shape === "axis" || mark.plan?.ties))) return marks;
  return marks.map((mark) => {
    if (mark.kind === "shape" && mark.plan?.ties) return betweenItems(marks, mark);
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
export const lightTurns = (shape: ShapeMark): boolean => shape.shape === "light" && (!!coneOf(shape) || !shape.plan?.beam || hasFront(lightLook(lightText(shape.plan), false, shape.plan.modifier)));
const DEFAULT_RADIUS_PT = 80;
export const radiusOf = (shape: ShapeMark): number | undefined => (shape.shape === "light" && shape.plan?.beam === "circle" ? (shape.plan.radius ?? DEFAULT_RADIUS_PT) : undefined);
export const halfFar = ({ angle, length, base }: NonNullable<PlanInfo["cone"]>) => base / 2 + Math.tan((Math.min(angle, MAX_CONE_DEGREES) * Math.PI) / 360) * length;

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
  if (shape.shape === "camera" || shape.shape === "actor" || shape.shape === "north" || cone || (shape.plan?.beam && lightTurns(shape))) out.push({ handle: { kind: "turn" }, at: place(0, front - turnGapPt) });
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

/* ---------- positions ---------- */

/** What can go from one position to the next: people, but also a camera on a dolly, a light that is moved, a rolling chair. */
export const canMoveOn = (kind: string): boolean => ["camera", "actor", "light", "furniture"].includes(kind);

/** The item at each of its positions: as it is, then where it goes next. One that isn't turned itself faces as the one before. */
export function positionsOf(shape: ShapeMark): ShapeMark[] {
  let rotation = shape.rotation;
  const later = ((canMoveOn(shape.shape) && shape.plan?.stops) || []).map((stop) => {
    rotation = stop.rotation ?? rotation;
    return { ...shape, x: stop.x - shape.widthPt / 2, y: stop.y - shape.heightPt / 2, rotation };
  });
  return [shape, ...later];
}

/** Which of an item's further positions is at a point, or -1. */
export const stopAt = (shape: ShapeMark, p: Point, marginPt: number): number =>
  positionsOf(shape)
    .slice(1)
    .findIndex((one) => hitsShape(one, p, marginPt));

const withStops = (shape: ShapeMark, stops: Stop[]): ShapeMark => {
  const { stops: _before, ...plan } = shape.plan ?? {};
  return { ...shape, plan: stops.length > 0 ? { ...plan, stops } : plan };
};

/** The item with one more position, right after the one numbered `after` (0 is where it starts). */
export function withPosition(shape: ShapeMark, after: number, at: Point): ShapeMark {
  const stops = shape.plan?.stops ?? [];
  return withStops(shape, [...stops.slice(0, after), { x: at.x, y: at.y }, ...stops.slice(after)]);
}

export const withoutStop = (shape: ShapeMark, index: number): ShapeMark => withStops(shape, (shape.plan?.stops ?? []).filter((_, i) => i !== index));

export const withStop = (shape: ShapeMark, index: number, patch: Partial<Stop>): ShapeMark =>
  withStops(shape, (shape.plan?.stops ?? []).map((stop, i) => (i === index ? { ...stop, ...patch } : stop)));

/** Where the handle that turns an item at one of its positions is, or null when turning it wouldn't show. */
export const turnSpot = (at: ShapeMark, gapPt: number): Point | null =>
  at.shape === "camera" || at.shape === "actor" || at.shape === "furniture" || lightTurns(at) ? rotateAround(shapeCenter(at), { x: 0, y: -at.heightPt / 2 - gapPt }, at.rotation) : null;

/** Which way a new camera, light or actor faces: the nearest actor, or else into the room. */
export function facing(marks: Mark[], at: Point): number {
  const shapes = marks.filter((mark): mark is ShapeMark => mark.kind === "shape");
  const away = (p: Point) => Math.hypot(p.x - at.x, p.y - at.y);
  const people = shapes.filter((shape) => shape.shape === "actor").map(shapeCenter).sort((a, b) => away(a) - away(b));
  const walls = shapes.filter((shape) => shape.shape === "wall").flatMap(endsOf);
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const to = people[0] ?? (walls.length > 0 ? { x: middle(walls.map((p) => p.x)), y: middle(walls.map((p) => p.y)) } : null);
  return !to || away(to) < 1 ? 0 : ((Math.atan2(to.y - at.y, to.x - at.x) * 180) / Math.PI + 450) % 360;
}

/** A new item as a click puts it down: facing what is there, or along the wall it is on. */
export function putDown(item: ShapeMark, at: Point, marks: Mark[], wallReachPt: number): ShapeMark {
  if (item.shape === "camera" || item.shape === "light" || item.shape === "actor") return { ...item, rotation: facing(marks, at) };
  return item.shape === "door" || item.shape === "window" ? alongWall(marks, item, at, wallReachPt) : item;
}

/* ---------- arrows between items ---------- */

/** What the ends of a movement arrow can be tied to. */
export const canTie = (shape: ShapeMark): boolean => ["camera", "actor", "light"].includes(shape.shape);

/** The items an arrow runs from and to, as far as they are on the plan. A setup's own version stands in for the room's. */
export function tiedItems(marks: Mark[], arrow: Mark): { from?: ShapeMark; to?: ShapeMark } {
  const ties = arrow.kind === "shape" && arrow.shape === "move" ? arrow.plan?.ties : undefined;
  if (!ties) return {};
  const find = (id: string | undefined) => (id ? marks.find((mark): mark is ShapeMark => mark.kind === "shape" && (mark.id === id || mark.from === id)) : undefined);
  const [from, to] = [find(ties.from), find(ties.to)];
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

export function withTies(arrow: ShapeMark, ties: NonNullable<PlanInfo["ties"]>): ShapeMark {
  const { ties: _before, ...plan } = arrow.plan ?? {};
  return { ...arrow, plan: ties.from || ties.to ? { ...plan, ties } : plan };
}

/** How far an actor's shoulders go to each side, in halves of their width. */
export const ACTOR_REACH = 1.5;

/** How far an item reaches from its middle toward a point. */
export function reachToward(shape: ShapeMark, p: Point): number {
  const [w, h] = [shape.widthPt / 2, shape.heightPt / 2];
  if (shape.shape === "actor") return w * ACTOR_REACH;
  const to = toLocal(shapeCenter(shape), p, shape.rotation);
  return Math.hypot(to.x, to.y) * Math.min(w / Math.max(Math.abs(to.x), 1e-6), h / Math.max(Math.abs(to.y), 1e-6));
}

/** An arrow drawn between the items it is tied to. It leaves from the last place the first one goes. */
function betweenItems(marks: Mark[], arrow: ShapeMark): ShapeMark {
  const { from, to } = tiedItems(marks, arrow);
  if (!from && !to) return arrow;
  const start = from && positionsOf(from).at(-1)!;
  const ends = endsOf(arrow);
  const [p, q] = [start ? shapeCenter(start) : ends[0], to ? shapeCenter(to) : ends[1]];
  const d = Math.hypot(q.x - p.x, q.y - p.y);
  const [off, short] = [start ? reachToward(start, q) + 3 : 0, to ? reachToward(to, p) + 4 : 0];
  if (d <= off + short + 1) return d < 1 ? arrow : withEnds(arrow, p, q);
  const u = { x: (q.x - p.x) / d, y: (q.y - p.y) / d };
  return withEnds(arrow, { x: p.x + u.x * off, y: p.y + u.y * off }, { x: q.x - u.x * short, y: q.y - u.y * short });
}

/** The side of a 180° line to stay on, as an area reaching across the page. */
export function goodSide(axis: ShapeMark, page: Pick<Sheet, "widthPt" | "heightPt">): Point[] {
  const c = shapeCenter(axis);
  const far = page.widthPt + page.heightPt;
  const at = (x: number, y: number) => rotateAround(c, { x, y }, axis.rotation);
  const y = axis.plan?.flip ? -far : far;
  return [at(-far, 0), at(far, 0), at(far, y), at(-far, y)];
}
