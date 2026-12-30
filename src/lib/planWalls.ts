/*
 * Walls that belong together. Nothing about it is stored: walls whose ends meet,
 * or that end on another wall, are joined, and a door or window lying in a wall
 * belongs to it. So plans from before this work the same way.
 */
import type { Edit } from "../model/edits";
import type { Mark, PlanScale, ShapeMark } from "../model/types";
import type { Point } from "./geometry";
import { newId } from "./ids";
import { alongWall, endsOf, newPlanItem, withEnds } from "./planItems";
import type { WallEdges } from "./planDrawing";
import { sizeFactor } from "./planSizes";
import { shapeCenter } from "./shapeGeometry";

type Ends = [Point, Point];

export const isWall = (mark: Mark): mark is ShapeMark => mark.kind === "shape" && mark.shape === "wall";
export const isOpening = (mark: Mark): mark is ShapeMark => mark.kind === "shape" && (mark.shape === "door" || mark.shape === "window");

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: Point, b: Point, by = 1): Point => ({ x: a.x + b.x * by, y: a.y + b.y * by });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (from: Point, to: Point): Point => {
  const d = far(from, to) || 1;
  return { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
};
/** A quarter turn. */
const across = (d: Point): Point => ({ x: -d.y, y: d.x });

/** How close to a wall's middle line something has to be to touch it. */
const touch = (wall: ShapeMark) => Math.max(2, wall.heightPt / 2);
/** Walls closer to the same direction than this (about 10 degrees) have no useful crossing. */
const SAME_WAY = 0.17;

/** How far along a line a point is, and how far beside it. */
function onLine([a, b]: Ends, p: Point): { along: number; off: number; length: number } {
  const d = unit(a, b);
  const v = minus(p, a);
  return { along: dot(v, d), off: cross(d, v), length: far(a, b) };
}

type Meeting = { wall: ShapeMark; dirs: Point[]; corner: boolean };

/** The walls that meet a wall at a point: those that end there, and those it ends on. */
export function meetingAt(walls: ShapeMark[], wall: ShapeMark, p: Point): Meeting[] {
  return walls.flatMap((other): Meeting[] => {
    if (other.id === wall.id) return [];
    const [a, b] = endsOf(other);
    const reach = Math.max(touch(other), touch(wall));
    if (far(a, p) <= reach) return [{ wall: other, dirs: [unit(a, b)], corner: true }];
    if (far(b, p) <= reach) return [{ wall: other, dirs: [unit(b, a)], corner: true }];
    const { along, off, length } = onLine([a, b], p);
    return Math.abs(off) <= reach && along > 0 && along < length ? [{ wall: other, dirs: [unit(p, a), unit(p, b)], corner: false }] : [];
  });
}

const wallsOf = (marks: Mark[]) => marks.filter(isWall);

/** Whether either end of a wall meets another. */
export function isJoined(marks: Mark[], wall: ShapeMark): boolean {
  const walls = wallsOf(marks);
  return endsOf(wall).some((p) => meetingAt(walls, wall, p).length > 0);
}

/** Where two lines cross, each given by a point and a direction. */
function crossing(p: Point, d: Point, q: Point, e: Point): Point | null {
  const turn = cross(d, e);
  return Math.abs(turn) < SAME_WAY ? null : plus(p, d, cross(minus(q, p), e) / turn);
}

/** The corners of a wall's end, on its left and right looking along it from there, and whether another wall goes on from it. */
function endCorners(walls: ShapeMark[], wall: ShapeMark, p: Point, d: Point): { corners: [Point, Point]; open: boolean } {
  const half = wall.heightPt / 2;
  const branches = meetingAt(walls, wall, p).flatMap(({ wall: other, dirs }) =>
    dirs.map((e) => ({ e, from: endsOf(other)[0], half: other.heightPt / 2, turn: (Math.atan2(cross(d, e), dot(d, e)) + Math.PI * 2) % (Math.PI * 2) }))
  );
  const corners = ([1, -1] as const).map((side) => {
    const edge = plus(p, across(d), side * half);
    if (branches.length === 0) return plus(edge, d, -half);
    // The first wall around on this side, and its face toward this one.
    const next = [...branches].sort((a, b) => side * (a.turn - b.turn))[0]!;
    const at = crossing(edge, d, plus(next.from, across(next.e), -side * next.half), next.e);
    // Walls going on the same way, or folding back sharply, have no corner to share.
    return at && far(at, p) <= 4 * Math.max(half, next.half) ? at : edge;
  });
  return { corners: corners as [Point, Point], open: branches.length > 0 };
}

/** The outlines of the walls with a look of their own, cut to fit the walls they meet, so no lines cross in a corner. */
export function wallEdges(marks: Mark[]): Map<string, WallEdges> {
  const walls = wallsOf(marks);
  return new Map(
    walls.filter((wall) => wall.fill || wall.outline).map((wall) => {
      const [a, b] = endsOf(wall);
      const [start, end] = [endCorners(walls, wall, a, unit(a, b)), endCorners(walls, wall, b, unit(b, a))];
      // Left from one end is right from the other.
      return [wall.id, { sides: [[start.corners[0], end.corners[1]], [start.corners[1], end.corners[0]]], open: [start.open, end.open] }];
    })
  );
}

/* ---------- doors and windows in a wall ---------- */

/** The wall a door or window lies in. */
export function wallOf(marks: Mark[], opening: ShapeMark): ShapeMark | undefined {
  const c = shapeCenter(opening);
  const [a, b] = endsOf(opening);
  return wallsOf(marks)
    .map((wall) => ({ wall, at: onLine(endsOf(wall), c), turn: Math.abs(cross(unit(a, b), unit(...endsOf(wall)))) }))
    .filter(({ wall, at, turn }) => turn < 0.05 && Math.abs(at.off) <= touch(wall) && at.along >= 0 && at.along <= at.length)
    .sort((p, q) => Math.abs(p.at.off) - Math.abs(q.at.off))[0]?.wall;
}

/** These marks, and the doors and windows in the walls among them. */
export function withOpenings(marks: Mark[], ids: string[]): string[] {
  const gone = new Set(ids);
  if (!marks.some((mark) => gone.has(mark.id) && isWall(mark))) return ids;
  return [...ids, ...marks.filter((mark) => isOpening(mark) && !mark.locked && !gone.has(mark.id) && gone.has(wallOf(marks, mark)?.id ?? "")).map((mark) => mark.id)];
}

/** A door or window after its wall changed: as far from the nearer end as it was, and no longer than the wall. */
function carried(opening: ShapeMark, from: ShapeMark, to: ShapeMark): ShapeMark {
  const [before, after] = [endsOf(from), endsOf(to)];
  const at = onLine(before, shapeCenter(opening));
  const length = far(...after);
  const half = Math.min(opening.widthPt, length) / 2;
  const [near, end] = [at.along - opening.widthPt / 2, at.length - at.along - opening.widthPt / 2];
  const wanted = Math.abs(near - end) < 0.5 ? length / 2 + at.along - at.length / 2 : near < end ? near + half : length - end - half;
  const along = Math.max(half, Math.min(length - half, wanted));
  const d = unit(...after);
  const c = plus(plus(after[0], d, along), across(d), at.off);
  const way = dot(unit(...endsOf(opening)), unit(...before)) < 0 ? -1 : 1;
  const heightPt = Math.abs(opening.heightPt - from.heightPt) < 0.01 ? to.heightPt : opening.heightPt;
  return withEnds({ ...opening, heightPt }, plus(c, d, -half * way), plus(c, d, half * way));
}

/* ---------- what follows when a wall changes ---------- */

const sameEnds = (a: Ends, b: Ends) => far(a[0], b[0]) < 1e-6 && far(a[1], b[1]) < 1e-6;

/** Where the end `p` of a wall goes when the wall it is joined to changes from one place to another. Null: it isn't joined there. */
function follow(p: Point, other: Point, from: Ends, to: Ends, reach: number): Point | null {
  for (const i of [0, 1] as const) if (far(p, from[i]) <= reach) return plus(p, minus(to[i], from[i]));
  const at = onLine(from, p);
  if (Math.abs(at.off) > reach || at.along < 0 || at.along > at.length) return null;
  if (Math.abs(onLine(to, p).off - at.off) < 1e-6) return p;
  // It ends partway along: it keeps its direction and gets longer or shorter, or stays at the same share of the wall.
  const [d, e] = [minus(p, other), minus(to[1], to[0])];
  const turn = cross(d, e);
  if (Math.abs(turn) > SAME_WAY * Math.hypot(d.x, d.y) * Math.hypot(e.x, e.y)) {
    const share = cross(minus(p, to[0]), d) / -turn;
    if (share >= 0 && share <= 1) return plus(to[0], e, share);
  }
  return plus(to[0], e, at.along / at.length);
}

type Carry = { walls?: boolean; still?: string[] };

/**
 * The marks after some walls were changed, with everything joined to those
 * walls brought along: corners stay closed, walls that end on one still reach
 * it, and doors and windows stay in theirs. Locked walls stay where they are.
 * With `walls` off only the doors and windows follow; `still` names walls that stay.
 */
export function carry(before: Mark[], after: Mark[], { walls = true, still = [] }: Carry = {}): Mark[] {
  const now = new Map(after.map((mark) => [mark.id, mark]));
  const old = wallsOf(before).filter((wall) => now.has(wall.id));
  const changed = old.filter((wall) => now.get(wall.id) !== wall);
  if (changed.length === 0) return after;
  const next = new Map<string, ShapeMark>();
  const moved = new Map(changed.map((wall) => [wall.id, { from: endsOf(wall), to: endsOf(now.get(wall.id) as ShapeMark), wall }] as const).filter(([, m]) => !sameEnds(m.from, m.to)));
  let wave = [...moved.values()];
  const waiting = new Set(old.filter((wall) => !wall.locked && !moved.has(wall.id) && !still.includes(wall.id)));
  while (walls && wave.length > 0) {
    const reached: typeof wave = [];
    for (const wall of waiting) {
      const from = endsOf(wall);
      const place = (p: Point, other: Point): Point => {
        for (const m of wave) {
          const to = follow(p, other, m.from, m.to, Math.max(touch(m.wall), touch(wall)));
          if (to) return to;
        }
        return p;
      };
      const to: Ends = [place(from[0], from[1]), place(from[1], from[0])];
      if (sameEnds(from, to)) continue;
      reached.push({ from, to, wall });
      next.set(wall.id, withEnds(now.get(wall.id) as ShapeMark, ...to));
      waiting.delete(wall);
    }
    wave = reached;
  }
  const was = new Map(before.map((mark) => [mark.id, mark]));
  for (const opening of after) {
    // One that was moved too is where it should be already.
    if (!isOpening(opening) || was.get(opening.id) !== opening) continue;
    const wall = wallOf(old, opening);
    const to = wall && (next.get(wall.id) ?? (now.get(wall.id) as ShapeMark));
    if (wall && to !== wall) {
      const place = carried(opening, wall, to!);
      if (place.heightPt !== opening.heightPt || !sameEnds(endsOf(place), endsOf(opening))) next.set(opening.id, place);
    }
  }
  return next.size === 0 ? after : after.map((mark) => next.get(mark.id) ?? mark);
}

/** Runs an edit, then brings along what is joined to the walls it changed. */
export const carrying =
  (edit: Edit, options?: Carry): Edit =>
  (project) => {
    const next = edit(project);
    return next === project ? project : { ...next, marks: carry(project.marks, next.marks, options) };
  };

/** For a drag, where each step starts over from how the walls were when it began. */
export const carryingFrom =
  (before: Mark[], edit: Edit, options?: Carry): Edit =>
  (project) =>
    before.some(isWall) ? carrying(edit, options)({ ...project, marks: before }) : edit(project);

/* ---------- moving one wall ---------- */

/** The wall that best says which way a corner can slide: the one most across this one. */
const leading = (meetings: Meeting[], d: Point): { wall: ShapeMark; dir: Point } | undefined =>
  meetings
    .map(({ wall, dirs }) => ({ wall, dir: dirs[0]!, turn: Math.abs(cross(dirs[0]!, d)) }))
    .filter(({ turn }) => turn > SAME_WAY)
    .sort((a, b) => b.turn - a.turn)[0];

/**
 * A wall and those that carry on from it in a straight line, as along two rooms
 * side by side. A corner added on a wall, where nothing else meets, ends the
 * run unless `through`.
 */
function straightRun(walls: ShapeMark[], wall: ShapeMark, through: boolean): ShapeMark[] {
  const run = [wall];
  for (const one of run) {
    const d = unit(...endsOf(one));
    for (const p of endsOf(one)) {
      const met = meetingAt(walls, one, p);
      if (!through && !leading(met, d)) continue;
      for (const { wall: next, dirs, corner } of met) if (corner && !next.locked && !run.includes(next) && Math.abs(cross(dirs[0]!, d)) < 0.02) run.push(next);
    }
  }
  return run;
}

/** Puts changed walls in place of what they were, and adds the new ones. */
export const replaceWalls =
  (next: ShapeMark[]): Edit =>
  (project) => {
    const byId = new Map(next.map((wall) => [wall.id, wall]));
    const marks = project.marks.map((mark) => {
      const wall = byId.get(mark.id);
      byId.delete(mark.id);
      return wall ?? mark;
    });
    return { ...project, marks: [...marks, ...byId.values()] };
  };

/** A pushed wall: what changed, with any new side walls, and the walls that stay where they were although it met them. */
export type Push = { walls: ShapeMark[]; still: string[] };

type PushOptions = {
  /** Lines up with other corners this close. */
  reach?: number;
  /** `exact` goes just as far as asked and takes the whole straight wall. The others leave no step shallower than the wall is thick. */
  how?: "drag" | "nudge" | "exact";
  /** Ids for new side walls, so each step of a drag makes the same ones. */
  ids?: string[];
};

/**
 * A joined wall pushed by some distance: it only goes sideways, and its ends
 * slide along the walls they meet. Past a corner that was added on a straight
 * wall it steps out from the rest, with a new wall closing the side.
 */
export function pushWall(marks: Mark[], wall: ShapeMark, by: Point, { reach = 0, how = "nudge", ids = [] }: PushOptions = {}): Push {
  const walls = wallsOf(marks);
  const start = endsOf(wall)[0];
  const d = unit(...endsOf(wall));
  const n = across(d);
  const run = straightRun(walls, wall, how === "exact");
  const meets = new Map(run.map((one) => [one, endsOf(one).map((p) => meetingAt(walls, one, p).filter((m) => !run.includes(m.wall)))]));
  const straightOn = (met: Meeting[]) => (how === "exact" || leading(met, d) ? undefined : met.find((m) => m.corner)?.wall);
  let offset = dot(by, n);
  if (reach > 0) {
    const near = walls
      .filter((one) => !run.includes(one))
      .flatMap(endsOf)
      .map((p) => dot(minus(p, start), n))
      .filter((at) => Math.abs(at - offset) <= reach)
      .sort((a, b) => Math.abs(a - offset) - Math.abs(b - offset))[0];
    if (near !== undefined) offset = near;
  }
  if (how !== "exact") {
    // How far to be level with what is beside it: closer than the wall is thick, it goes level or a full step away.
    const levels = run.flatMap((one) =>
      endsOf(one).flatMap((p, i) => {
        const met = meets.get(one)![i]!;
        if (straightOn(met)) return [0];
        return met.flatMap((m) => (m.corner && Math.abs(cross(m.dirs[0]!, d)) > SAME_WAY ? endsOf(m.wall).filter((q) => far(p, q) > touch(m.wall)).map((q) => dot(minus(q, p), n)) : []));
      })
    );
    const step = wall.heightPt;
    const close = levels.filter((at) => Math.abs(offset - at) > 1e-6 && Math.abs(offset - at) < step - 1e-6).sort((a, b) => Math.abs(offset - a) - Math.abs(offset - b))[0];
    if (close !== undefined) {
      const away = how === "drag" ? Math.abs(offset - close) >= step / 2 : Math.abs(offset - close) > Math.abs(close);
      offset = away ? close + Math.sign(offset - close) * step : close;
    }
  }
  const added: ShapeMark[] = [];
  const still: string[] = [];
  const moved = run.map((one) => {
    const slide = (p: Point, i: 0 | 1): Point => {
      const met = meets.get(one)![i]!;
      const beside = straightOn(met);
      const along = leading(met, d)?.dir ?? n;
      const to = plus(p, along, offset / dot(along, n));
      if (beside && Math.abs(offset) > 1e-6) {
        still.push(beside.id);
        added.push(withEnds(likeWall(one, ids[added.length]), p, to));
      }
      return to;
    };
    const [a, b] = endsOf(one);
    return withEnds(one, slide(a, 0), slide(b, 1));
  });
  return { walls: [...moved, ...added], still };
}

/* ---------- adding and removing corners ---------- */

/** Another wall that looks the same. */
function likeWall({ locked: _locked, from: _from, ...wall }: ShapeMark, id: string = newId()): ShapeMark {
  return { ...wall, id };
}

/** Cuts a wall in two at a point, so either part can be pushed out. Not inside a door or window: beside it. Null when there is no room. */
export function splitWall(marks: Mark[], id: string, at: Point): { marks: Mark[]; parts: [ShapeMark, ShapeMark] } | null {
  const wall = marks.find((mark): mark is ShapeMark => mark.id === id && isWall(mark));
  if (!wall || wall.locked) return null;
  const ends = endsOf(wall);
  const least = wall.heightPt * 1.5;
  const { along, length } = onLine(ends, at);
  const taken = marks
    .filter((mark): mark is ShapeMark => isOpening(mark) && wallOf(marks, mark)?.id === id)
    .map((opening) => {
      const c = onLine(ends, shapeCenter(opening)).along;
      return [c - opening.widthPt / 2, c + opening.widthPt / 2] as const;
    });
  const spot = [along, least, length - least, ...taken.flat()]
    .filter((s) => s >= least - 1e-6 && s <= length - least + 1e-6 && !taken.some(([from, to]) => s > from + 1e-6 && s < to - 1e-6))
    .sort((a, b) => Math.abs(a - along) - Math.abs(b - along))[0];
  if (spot === undefined) return null;
  const middle = plus(ends[0], unit(...ends), spot);
  const parts: [ShapeMark, ShapeMark] = [withEnds(wall, ends[0], middle), withEnds(likeWall(wall), middle, ends[1])];
  return { marks: marks.flatMap((mark) => (mark === wall ? parts : [mark])), parts };
}

/** The end of a wall near a point where exactly one other wall meets it: a corner that can be taken out. */
export function cornerNear(marks: Mark[], wall: ShapeMark, p: Point, reachPt: number): { end: 0 | 1; other: ShapeMark } | null {
  const walls = wallsOf(marks);
  for (const end of [0, 1] as const) {
    const at = endsOf(wall)[end];
    const met = far(at, p) <= reachPt ? meetingAt(walls, wall, at) : [];
    if (met.length === 1 && met[0]!.corner && !wall.locked && !met[0]!.wall.locked) return { end, other: met[0]!.wall };
  }
  return null;
}

/** Takes out a corner: the two walls that meet there become one straight wall. Doors and windows go into it where they were. */
export function removeCorner(marks: Mark[], wall: ShapeMark, { end, other }: { end: 0 | 1; other: ShapeMark }): Mark[] {
  const ends = endsOf(wall);
  const [p, q] = endsOf(other);
  const beyond = far(p, ends[end]) < far(q, ends[end]) ? q : p;
  if (far(beyond, ends[1 - end]!) < 1) return marks;
  const one = end === 0 ? withEnds(wall, beyond, ends[1]) : withEnds(wall, ends[0], beyond);
  const theirs = marks.filter((mark): mark is ShapeMark => isOpening(mark) && [wall.id, other.id].includes(wallOf(marks, mark)?.id ?? ""));
  // Both become the whole wall for a moment, so what ends on either finds it.
  const both = replaceWalls([one, far(p, ends[end]) < far(q, ends[end]) ? withEnds(other, ends[1 - end]!, q) : withEnds(other, p, ends[1 - end]!)]);
  const next = carry(marks, both({ marks } as Parameters<Edit>[0]).marks);
  return next.flatMap((mark) => {
    if (mark.id === other.id) return [];
    const opening = theirs.find((was) => was.id === mark.id);
    return [opening ? alongWall([one], opening, shapeCenter(opening), Infinity) : mark];
  });
}

/** Walls pushed level again until nothing was left of them. */
export function closedWalls(before: Mark[], after: Mark[]): string[] {
  const was = new Map(before.map((mark) => [mark.id, mark]));
  return after.flatMap((mark) => (isWall(mark) && mark.widthPt < 1.5 && ((was.get(mark.id) as ShapeMark | undefined)?.widthPt ?? 9) >= 1.5 ? [mark.id] : []));
}

/** A point pulled into line with the corners of walls, and the corners it met. */
export function lineUpCorner(corners: Point[], p: Point, reachPt: number): { at: Point; with: Point[] } {
  const nearest = (axis: "x" | "y") => corners.filter((q) => Math.abs(q[axis] - p[axis]) <= reachPt).sort((a, b) => Math.abs(a[axis] - p[axis]) - Math.abs(b[axis] - p[axis]))[0];
  const [x, y] = [nearest("x"), nearest("y")];
  return { at: { x: x?.x ?? p.x, y: y?.y ?? p.y }, with: [...(x ? [x] : []), ...(y ? [y] : [])] };
}

/** The same for a wall drawn from a point: it keeps its direction and stops level with a corner. */
export function lineUpLength(walls: ShapeMark[], from: Point, p: Point, reachPt: number): { at: Point; with: Point[] } {
  const d = unit(from, p);
  const near = walls
    .flatMap(endsOf)
    .flatMap((q) => (["x", "y"] as const).flatMap((axis) => (Math.abs(d[axis]) > SAME_WAY ? [{ q, at: plus(from, d, (q[axis] - from[axis]) / d[axis]) }] : [])))
    .filter(({ q, at }) => far(at, p) <= reachPt && far(at, from) > reachPt && far(at, q) > 0.01)
    .sort((a, b) => far(a.at, p) - far(b.at, p))[0];
  return near ? { at: near.at, with: [near.q] } : { at: p, with: [] };
}

/* ---------- whole rooms ---------- */

export const ROOM_SHAPES = ["square", "l", "u", "t"] as const;
export type RoomShape = (typeof ROOM_SHAPES)[number];
export const ROOM_NAMES: Record<RoomShape, string> = { square: "Square room", l: "L-shaped room", u: "U-shaped room", t: "T-shaped room" };

/** Corners as shares of the room's width and depth. */
const CORNERS: Record<RoomShape, [number, number][]> = {
  square: [[0, 0], [1, 0], [1, 1], [0, 1]],
  l: [[0, 0], [1, 0], [1, 0.55], [0.55, 0.55], [0.55, 1], [0, 1]],
  u: [[0, 0], [1, 0], [1, 1], [0.7, 1], [0.7, 0.45], [0.3, 0.45], [0.3, 1], [0, 1]],
  t: [[0, 0], [1, 0], [1, 0.45], [0.7, 0.45], [0.7, 1], [0.3, 1], [0.3, 0.45], [0, 0.45]],
};

/** The walls of a room between two opposite corners. One that would lie on a wall that is there already is left out. */
export function roomWalls(shape: RoomShape, page: number, a: Point, b: Point, marks: Mark[], scale?: PlanScale): ShapeMark[] {
  const corners = CORNERS[shape].map(([x, y]) => ({ x: a.x + (b.x - a.x) * x, y: a.y + (b.y - a.y) * y }));
  const there = wallsOf(marks);
  const covered = (p: Point, q: Point) =>
    there.some((wall) => [p, q].every((one) => {
      const { along, off, length } = onLine(endsOf(wall), one);
      return Math.abs(off) <= touch(wall) && along >= -touch(wall) && along <= length + touch(wall);
    }));
  return corners.flatMap((p, i) => {
    const q = corners[(i + 1) % corners.length]!;
    return far(p, q) < 1 || covered(p, q) ? [] : [withEnds(newPlanItem("wall", page, p, marks, scale), p, q)];
  });
}

/** The usual size of a room put down with a click, inside its walls. */
export function usualRoom(shape: RoomShape, at: Point, scale?: PlanScale): [Point, Point] {
  const k = sizeFactor(scale);
  const thick = 8 * k;
  const one = scale?.unit === "m" ? scale.pt : 18 * k;
  const [w, h] = scale?.unit === "m" ? (shape === "square" ? [4, 4] : [5, 4]) : shape === "square" ? [12, 12] : [16, 12];
  const [x, y] = [(w * one + thick) / 2, (h * one + thick) / 2];
  return [{ x: at.x - x, y: at.y - y }, { x: at.x + x, y: at.y + y }];
}

/** The width and depth inside walls that close a room, across its longest wall and the other way. Null for anything else. */
export function roomSize(marks: Mark[]): [number, number] | null {
  const walls = wallsOf(marks);
  if (walls.length < 3 || !marks.every((mark) => isWall(mark) || isOpening(mark)) || !walls.every((wall) => endsOf(wall).every((p) => meetingAt(walls, wall, p).length > 0))) return null;
  const longest = walls.reduce((a, b) => (b.widthPt > a.widthPt ? b : a));
  const d = unit(...endsOf(longest));
  const corners = walls.flatMap(endsOf);
  const reach = (way: Point) => {
    const at = corners.map((p) => dot(p, way));
    return Math.max(...at) - Math.min(...at) - longest.heightPt;
  };
  const [w, h] = [reach(d), reach(across(d))];
  // Named across the page first.
  return Math.abs(d.x) >= Math.abs(d.y) ? [w, h] : [h, w];
}

/* ---------- lengths, measured inside the room ---------- */

/** A wall's length along the inside of its room: how long, where that starts and ends along its middle, and which side the room is on. */
export type WallSize = { length: number; from: Point; to: Point; side: 1 | -1 };

type Piece = { wall: ShapeMark; a: number; b: number };

/** The walls cut where others end on them, as nodes and pieces between them. */
function pieces(walls: ShapeMark[]): { nodes: Point[]; pieces: Piece[] } {
  const nodes: Point[] = [];
  const nodeAt = (p: Point, reach: number) => {
    const at = nodes.findIndex((q) => far(p, q) <= reach);
    return at >= 0 ? at : nodes.push(p) - 1;
  };
  const list = walls.flatMap((wall): Piece[] => {
    const [a, b] = endsOf(wall);
    const cuts = walls
      .filter((other) => other !== wall)
      .flatMap(endsOf)
      .map((p) => ({ p, at: onLine([a, b], p) }))
      .filter(({ at }) => Math.abs(at.off) <= touch(wall) && at.along > touch(wall) && at.along < at.length - touch(wall))
      .sort((p, q) => p.at.along - q.at.along)
      .map(({ p }) => p);
    const along = [a, ...cuts, b].map((p) => nodeAt(p, touch(wall)));
    return along.slice(1).flatMap((to, i) => (to === along[i] ? [] : [{ wall, a: along[i]!, b: to }]));
  });
  return { nodes, pieces: list };
}

/** How far round from one direction to another, turning toward a side: more than 0, up to a full turn. */
function turnTo(from: Point, to: Point, side: 1 | -1): number {
  const angle = Math.atan2(cross(from, to) * side, dot(from, to));
  return angle <= 1e-6 ? angle + Math.PI * 2 : angle;
}

/** The area of the space on one side of a piece, or 0 when it isn't closed in. */
function areaBeside(piece: Piece, side: 1 | -1, nodes: Point[], list: Piece[]): number {
  let [from, to] = [piece.a, piece.b];
  let area = 0;
  for (let i = 0; i <= list.length * 2; i += 1) {
    const [p, q] = [nodes[from]!, nodes[to]!];
    area += cross(p, q) / 2;
    const back = unit(q, p);
    const onward = list
      .flatMap((one) => (one.a === to ? [one.b] : one.b === to ? [one.a] : []))
      .sort((a, b) => turnTo(back, unit(q, nodes[a]!), side === 1 ? -1 : 1) - turnTo(back, unit(q, nodes[b]!), side === 1 ? -1 : 1))[0]!;
    [from, to] = [to, onward];
    if (from === piece.a && to === piece.b) return area * side > 1 ? area * side : 0;
  }
  return 0;
}

const known = new WeakMap<Mark[], Map<string, WallSize>>();

/** The inside length of every wall. */
export function wallSizes(marks: Mark[]): Map<string, WallSize> {
  const before = known.get(marks);
  if (before) return before;
  const walls = wallsOf(marks);
  const cut = pieces(walls);
  const out = new Map<string, WallSize>();
  for (const wall of walls) {
    const ends = endsOf(wall);
    const d = unit(...ends);
    const met = ends.map((p) => meetingAt(walls, wall, p).flatMap((m) => m.dirs.map((dir) => ({ dir, thick: m.wall.heightPt }))));
    const piece = cut.pieces.find((one) => one.wall === wall);
    const [right, left] = ([1, -1] as const).map((side) => (piece ? areaBeside(piece, side, cut.nodes, cut.pieces) : 0));
    // Between two rooms the smaller one counts. With none, the side the walls it meets are on.
    const lean = met.flat().reduce((sum, { dir }) => sum + Math.sign(Math.round(cross(d, dir) * 100)), 0);
    const side = right! > 0 && (left === 0 || right! <= left!) ? 1 : left! > 0 ? -1 : lean < 0 ? -1 : 1;
    const inset = ([0, 1] as const).map((i) => {
      const out = i === 0 ? d : { x: -d.x, y: -d.y };
      const turning = i === 0 ? side : side === 1 ? -1 : 1;
      const next = met[i]!.map((one) => ({ ...one, turn: turnTo(out, one.dir, turning) })).sort((a, b) => a.turn - b.turn)[0];
      if (!next || Math.abs(cross(out, next.dir)) < SAME_WAY) return 0;
      let m = across(next.dir);
      if (dot(m, out) < 0) m = { x: -m.x, y: -m.y };
      const face = plus({ x: 0, y: 0 }, across(d), (side * wall.heightPt) / 2);
      return ((next.turn < Math.PI ? 1 : -1) * (next.thick / 2) - dot(face, m)) / dot(out, m);
    });
    const whole = far(...ends);
    if (inset[0]! + inset[1]! >= whole) inset.fill(0);
    out.set(wall.id, { length: whole - inset[0]! - inset[1]!, from: plus(ends[0], d, inset[0]), to: plus(ends[1], d, -inset[1]!), side });
  }
  known.set(marks, out);
  return out;
}

/**
 * Gives a wall an inside length. The wall across its far end moves, so a square
 * room stays square. An end that is free moves first, else the right or lower one.
 */
export function resizeWall(marks: Mark[], id: string, length: number): Mark[] {
  const wall = marks.find((mark): mark is ShapeMark => mark.id === id && isWall(mark));
  const size = wallSizes(marks).get(id);
  if (!wall || !size || !(length > 0) || Math.abs(length - size.length) < 1e-6) return marks;
  const walls = wallsOf(marks);
  const ends = endsOf(wall);
  const rank = ([0, 1] as const).map((i) => {
    const met = meetingAt(walls, wall, ends[i]);
    const [p, q] = [ends[i], ends[1 - i]!];
    const d = unit(q, p);
    const hold = leading(met.filter((m) => !m.wall.locked), d)?.wall;
    const later = Math.abs(d.x) > Math.abs(d.y) ? d.x > 0 : d.y > 0;
    return { p, q, d, hold, score: (met.length === 0 ? 8 : 0) + (hold ? 4 : 0) + (met.some((m) => m.corner) ? 2 : 0) + (later ? 1 : 0) };
  });
  const end = rank[0]!.score > rank[1]!.score ? rank[0]! : rank[1]!;
  const by = plus({ x: 0, y: 0 }, end.d, length - size.length);
  const next = end.hold ? pushWall(marks, end.hold, by, { how: "exact" }).walls : end.p === ends[0] ? [withEnds(wall, plus(end.p, by), end.q)] : [withEnds(wall, end.q, plus(end.p, by))];
  const byId = new Map(next.map((one) => [one.id, one]));
  return carry(marks, marks.map((mark) => byId.get(mark.id) ?? mark));
}
