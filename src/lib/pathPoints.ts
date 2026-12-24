/*
 * The points of a drawn path and the curves between them. Everything here
 * works on plain coordinates; lib/shapeGeometry.ts maps them into a shape's box.
 */
import type { PathPoint, PathPointKind, Point } from "../model/types";

export type PathLine = {
  points: PathPoint[];
  closed: boolean;
  /** Points with no kind of their own are "auto" instead of "corner". */
  smooth?: boolean;
};
export type Handles = { in?: Point; out?: Point };
export type HandleSide = "in" | "out";

/** Straight pieces drawn per curve. */
const STEPS = 20;

const plus = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const size = (a: Point) => Math.hypot(a.x, a.y);
const unit = (a: Point): Point => {
  const d = size(a) || 1;
  return { x: a.x / d, y: a.y / d };
};
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

export function pointKind(point: PathPoint, smooth?: boolean): PathPointKind {
  return point.kind ?? (smooth ? "auto" : "corner");
}

/** Whether the path ends where it began. */
const loops = (line: PathLine) => line.closed && line.points.length >= 3;

/** Handles that carry the curve evenly through a point, from its neighbours. */
function autoHandles(line: PathLine, i: number): Handles {
  const { points } = line;
  const n = points.length;
  const at = points[i]!;
  const prev = points[i - 1] ?? (loops(line) ? points[n - 1]! : at);
  const next = points[i + 1] ?? (loops(line) ? points[0]! : at);
  const lean = minus(next, prev);
  return { in: plus(at, lean, -1 / 6), out: plus(at, lean, 1 / 6) };
}

/** The handles a point has right now. Corners have none. */
export function handlesAt(line: PathLine, i: number): Handles {
  const point = line.points[i]!;
  const kind = pointKind(point, line.smooth);
  if (kind === "corner") return {};
  if (kind === "auto") return autoHandles(line, i);
  return { in: point.in, out: point.out };
}

/** The curve (or straight edge) from point `i` to the next one. */
function spanOf(line: PathLine, i: number): { a: Point; b: Point; c1: Point; c2: Point; straight: boolean } {
  const j = (i + 1) % line.points.length;
  const a = line.points[i]!;
  const b = line.points[j]!;
  const out = handlesAt(line, i).out;
  const into = handlesAt(line, j).in;
  return { a, b, c1: out ?? a, c2: into ?? b, straight: !out && !into };
}

const spanCount = (line: PathLine) => (loops(line) ? line.points.length : line.points.length - 1);

function bezierAt(a: Point, c1: Point, c2: Point, b: Point, t: number): Point {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
  return { x: w[0] * a.x + w[1] * c1.x + w[2] * c2.x + w[3] * b.x, y: w[0] * a.y + w[1] * c1.y + w[2] * c2.y + w[3] * b.y };
}

function spanPoints(line: PathLine, i: number): Point[] {
  const { a, b, c1, c2, straight } = spanOf(line, i);
  const ends = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  return straight ? ends : Array.from({ length: STEPS + 1 }, (_, s) => bezierAt(a, c1, c2, b, s / STEPS));
}

/**
 * The path as drawn: every point along it, and the same split into runs at its
 * sharp points. Patterns flow along a run and start again at a corner.
 */
export function drawnPath(line: PathLine): { points: Point[]; runs: Point[][] } {
  const n = line.points.length;
  const spans = Array.from({ length: spanCount(line) }, (_, i) => spanPoints(line, i));
  const points = spans.flatMap((span, i) => (i === 0 ? span : span.slice(1)));
  // A closed path is drawn back to its start, so drop the repeat.
  if (loops(line)) points.pop();
  const sharp = (i: number) => ["corner", "free"].includes(pointKind(line.points[i % n]!, line.smooth));
  const first = loops(line) ? Math.max(0, line.points.findIndex((_, i) => sharp(i))) : 0;
  const runs: Point[][] = [];
  for (let s = 0; s < spans.length; s += 1) {
    const i = (first + s) % spans.length;
    if (s === 0 || sharp(i)) runs.push([...spans[i]!]);
    else runs[runs.length - 1]!.push(...spans[i]!.slice(1));
  }
  return { points, runs };
}

const replaceAt = (line: PathLine, i: number, point: PathPoint): PathLine => ({ ...line, points: line.points.map((p, j) => (j === i ? point : p)) });

/** Moves a point; its own handles come along. */
export function movePoint(line: PathLine, i: number, to: Point): PathLine {
  const point = line.points[i]!;
  const by = minus(to, point);
  const next: PathPoint = { ...point, x: to.x, y: to.y };
  if (point.in) next.in = plus(point.in, by);
  if (point.out) next.out = plus(point.out, by);
  return replaceAt(line, i, next);
}

/** Turns a point into another kind. Smooth and free start from the handles it has, or the ones auto would give. */
export function setPointKind(line: PathLine, i: number, kind: PathPointKind): PathLine {
  const point = line.points[i]!;
  const bare = { x: point.x, y: point.y, kind };
  if (kind === "corner" || kind === "auto") return replaceAt(line, i, bare);
  const now = handlesAt(line, i);
  const auto = autoHandles(line, i);
  let into = now.in ?? auto.in!;
  const out = now.out ?? auto.out!;
  if (kind === "smooth") {
    // Line the two handles up, each keeping its length.
    const lean = unit(minus(unit(minus(out, point)), unit(minus(into, point))));
    const along = size(lean) > 0.5 ? lean : unit(minus(out, point));
    into = plus(point, along, -size(minus(into, point)));
    return replaceAt(line, i, { ...bare, in: into, out: plus(point, along, size(minus(out, point))) });
  }
  return replaceAt(line, i, { ...bare, in: into, out });
}

/** Moves one handle. On a smooth point the other one turns with it; `alone` breaks them apart. */
export function moveHandle(line: PathLine, i: number, side: HandleSide, to: Point, alone = false): PathLine {
  const kind = pointKind(line.points[i]!, line.smooth);
  const free = alone || kind === "free";
  const ready = setPointKind(line, i, free ? "free" : "smooth");
  const point = ready.points[i]!;
  const other: HandleSide = side === "in" ? "out" : "in";
  const next: PathPoint = { ...point, [side]: { x: to.x, y: to.y } };
  if (!free) next[other] = plus(point, unit(minus(point, to)), size(minus(point[other]!, point)));
  return replaceAt(ready, i, next);
}

/** Pulls an even pair of handles out of a point, `to` being the outgoing one (click-drag while drawing). */
export function pullHandles(line: PathLine, i: number, to: Point): PathLine {
  const { x, y } = line.points[i]!;
  return replaceAt(line, i, { x, y, kind: "smooth", out: { x: to.x, y: to.y }, in: { x: 2 * x - to.x, y: 2 * y - to.y } });
}

/** The spot on the path closest to `p`: which span, and how far along it (0–1). */
export function nearestOnPath(line: PathLine, p: Point): { span: number; t: number; distance: number } | null {
  let best: { span: number; t: number; distance: number } | null = null;
  for (let span = 0; span < spanCount(line); span += 1) {
    const pts = spanPoints(line, span);
    for (let s = 0; s < pts.length - 1; s += 1) {
      const edge = minus(pts[s + 1]!, pts[s]!);
      const along = Math.max(0, Math.min(1, dot(minus(p, pts[s]!), edge) / (dot(edge, edge) || 1)));
      const distance = size(minus(p, plus(pts[s]!, edge, along)));
      if (!best || distance < best.distance) best = { span, t: (s + along) / (pts.length - 1), distance };
    }
  }
  return best;
}

/** Adds a point on the path without changing its shape. */
export function addPointOn(line: PathLine, span: number, t: number): PathLine {
  const { a, b, c1, c2, straight } = spanOf(line, span);
  const j = (span + 1) % line.points.length;
  if (straight) {
    const at = mix(a, b, t);
    return { ...line, points: [...line.points.slice(0, span + 1), { ...at, kind: "corner" }, ...line.points.slice(span + 1)] };
  }
  const a1 = mix(a, c1, t);
  const mid = mix(c1, c2, t);
  const b1 = mix(c2, b, t);
  const into = mix(a1, mid, t);
  const out = mix(mid, b1, t);
  // The neighbours keep the curve they had, so auto ones hold their handles from here on.
  const settle = (i: number, side: HandleSide, handle: Point): PathPoint => {
    const point = line.points[i]!;
    const kind = pointKind(point, line.smooth);
    if (kind === "corner") return point;
    return { x: point.x, y: point.y, ...handlesAt(line, i), kind: kind === "auto" ? "smooth" : kind, [side]: handle };
  };
  const points = line.points.map((p, i) => (i === span ? settle(i, "out", a1) : i === j ? settle(i, "in", b1) : p));
  points.splice(span + 1, 0, { ...mix(into, out, t), kind: "smooth", in: into, out });
  return { ...line, points };
}

/** Removes a point, unless only two are left. */
export function removePoint(line: PathLine, i: number): PathLine {
  return line.points.length <= 2 ? line : { ...line, points: line.points.filter((_, j) => j !== i) };
}

/* ---------- freehand strokes ---------- */

const CORNER_TURN = Math.PI / 3;

/** The direction a stroke leaves `from` in, read `reach` along it so one shaky sample can't tilt it. */
function headingFrom(pts: Point[], from: number, step: 1 | -1, reach: number): Point {
  let i = from + step;
  while (pts[i + step] && size(minus(pts[i]!, pts[from]!)) < reach) i += step;
  return unit(minus(pts[i]!, pts[from]!));
}

/** Evens out the pointer's pixel steps. The ends stay put. */
function steady(pts: Point[]): Point[] {
  let out = pts;
  for (let pass = 0; pass < 4; pass += 1) {
    out = out.map((p, i) => (i === 0 || i === out.length - 1 ? p : mix(p, mix(out[i - 1]!, out[i + 1]!, 0.5), 0.5)));
  }
  return out;
}

/** Where a freehand stroke turns sharply (its first and last samples included), read `reach` back and ahead. */
function strokeCorners(pts: Point[], reach: number): number[] {
  const turnAt = (i: number): number => {
    let a = i;
    let b = i;
    while (a > 0 && size(minus(pts[i]!, pts[a]!)) < reach) a -= 1;
    while (b < pts.length - 1 && size(minus(pts[b]!, pts[i]!)) < reach) b += 1;
    if (size(minus(pts[i]!, pts[a]!)) < reach || size(minus(pts[b]!, pts[i]!)) < reach) return 0;
    return Math.acos(Math.max(-1, Math.min(1, dot(unit(minus(pts[i]!, pts[a]!)), unit(minus(pts[b]!, pts[i]!))))));
  };
  const turns = pts.map((_, i) => turnAt(i));
  const out = [0];
  for (let i = 1; i < pts.length - 1; i += 1) {
    if (turns[i]! < CORNER_TURN) continue;
    // The sharpest sample nearby is the corner.
    let sharpest = true;
    for (let j = 1; j < pts.length - 1; j += 1) {
      if (j !== i && size(minus(pts[j]!, pts[i]!)) < reach && (turns[j]! > turns[i]! || (turns[j] === turns[i] && j < i))) sharpest = false;
    }
    if (sharpest) out.push(i);
  }
  return [...out, pts.length - 1];
}

type Curve = [Point, Point, Point, Point];

/** Fits curves to a run of samples, splitting where one curve is not close enough (Schneider's method). */
function fitCurves(pts: Point[], from: Point, to: Point, tolerance: number): Curve[] {
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  const third = size(minus(b, a)) / 3;
  if (pts.length <= 2) return [[a, plus(a, from, third), plus(b, to, third), b]];
  const t = [0];
  for (let i = 1; i < pts.length; i += 1) t.push(t[i - 1]! + size(minus(pts[i]!, pts[i - 1]!)));
  const total = t[t.length - 1]! || 1;
  let at = t.map((d) => d / total);
  let curve: Curve = [a, a, b, b];
  let worst = 0;
  let split = Math.floor(pts.length / 2);
  for (let round = 0; round < 4; round += 1) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    pts.forEach((p, i) => {
      const s = at[i]!;
      const u = 1 - s;
      const b1 = 3 * u * u * s;
      const b2 = 3 * u * s * s;
      const rest = minus(p, bezierAt(a, a, b, b, s));
      c00 += b1 * b1;
      c01 += b1 * b2 * dot(from, to);
      c11 += b2 * b2;
      x0 += b1 * dot(from, rest);
      x1 += b2 * dot(to, rest);
    });
    const det = c00 * c11 - c01 * c01;
    let l = det ? (x0 * c11 - x1 * c01) / det : 0;
    let r = det ? (c00 * x1 - c01 * x0) / det : 0;
    // Handles that vanish or run off far past the curve are a bad fit: use plain ones.
    if (l < third * 0.01 || r < third * 0.01 || l > total || r > total) l = r = third;
    curve = [a, plus(a, from, l), plus(b, to, r), b];
    worst = 0;
    pts.forEach((p, i) => {
      const d = size(minus(p, bezierAt(...curve, at[i]!)));
      if (d > worst) {
        worst = d;
        split = i;
      }
    });
    if (worst <= tolerance) return [curve];
    // Line the samples up with the curve again and retry.
    at = at.map((s, i) => {
      let best = s;
      let near = size(minus(pts[i]!, bezierAt(...curve, s)));
      for (const step of [-0.04, -0.02, -0.01, 0.01, 0.02, 0.04]) {
        const tryAt = Math.max(0, Math.min(1, s + step));
        const d = size(minus(pts[i]!, bezierAt(...curve, tryAt)));
        if (d < near) {
          near = d;
          best = tryAt;
        }
      }
      return i === 0 ? 0 : i === pts.length - 1 ? 1 : best;
    });
  }
  split = Math.max(1, Math.min(pts.length - 2, split));
  const lean = unit(minus(headingFrom(pts, split, -1, tolerance * 3), headingFrom(pts, split, 1, tolerance * 3)));
  return [
    ...fitCurves(pts.slice(0, split + 1), from, lean, tolerance),
    ...fitCurves(pts.slice(split), { x: -lean.x, y: -lean.y }, to, tolerance),
  ];
}

/**
 * A freehand stroke as a few editable points: smooth along its curves, sharp at
 * its corners. `tolerance` is how far the curves may stray from the samples.
 */
export function fitStroke(samples: Point[], tolerance: number): PathPoint[] {
  const pts = samples.filter((p, i) => i === 0 || size(minus(p, samples[i - 1]!)) > 0.01);
  if (pts.length < 3) return pts.map(({ x, y }) => ({ x, y }));
  const corners = strokeCorners(pts, Math.max(6, tolerance * 4));
  const out: PathPoint[] = [{ x: pts[0]!.x, y: pts[0]!.y }];
  for (let c = 0; c < corners.length - 1; c += 1) {
    const run = steady(pts.slice(corners[c]!, corners[c + 1]! + 1));
    const a = run[0]!;
    const b = run[run.length - 1]!;
    const chord = unit(minus(b, a));
    const bend = Math.max(...run.map((p) => Math.abs((p.x - a.x) * chord.y - (p.y - a.y) * chord.x)));
    if (bend <= tolerance && size(minus(b, a)) > 0.01) {
      out.push({ x: b.x, y: b.y });
      continue;
    }
    const curves = fitCurves(run, headingFrom(run, 0, 1, tolerance * 3), headingFrom(run, run.length - 1, -1, tolerance * 3), tolerance);
    curves.forEach((curve, i) => {
      const start = out[out.length - 1]!;
      start.out = curve[1];
      start.kind = i === 0 ? "free" : "smooth";
      out.push({ x: curve[3].x, y: curve[3].y, in: curve[2], kind: "free" });
    });
  }
  return out;
}
