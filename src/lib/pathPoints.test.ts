import { describe, expect, it } from "vitest";
import type { Point, ShapeMark } from "../model/types";
import {
  addPointOn, drawnPath, fitStroke, handlesAt, moveHandle, movePoint, nearestOnPath, pullHandles, removePoint, setPointKind, type PathLine,
} from "./pathPoints";
import { pagePath, shapeOutline, withPagePath } from "./shapeGeometry";
import { smoothPath } from "../test/smoothPath";

const zig: Point[] = [{ x: 0, y: 0 }, { x: 40, y: 60 }, { x: 90, y: 10 }, { x: 130, y: 70 }];
const line = (extra: Partial<PathLine> = {}): PathLine => ({ points: zig.map((p) => ({ ...p })), closed: false, ...extra });
const off = (p: Point, path: PathLine) => nearestOnPath(path, p)!.distance;
const sameCurve = (a: Point[], b: Point[]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((p, i) => {
    expect(p.x).toBeCloseTo(b[i]!.x, 6);
    expect(p.y).toBeCloseTo(b[i]!.y, 6);
  });
};
/** Both handles and the point on one straight line, on opposite sides. */
const inLine = (path: PathLine, i: number) => {
  const p = path.points[i]!;
  const h = handlesAt(path, i);
  const a = Math.atan2(h.out!.y - p.y, h.out!.x - p.x);
  const b = Math.atan2(p.y - h.in!.y, p.x - h.in!.x);
  expect(Math.cos(a - b)).toBeCloseTo(1, 6);
};

describe("path points", () => {
  it("draws older smooth and straight paths exactly as before", () => {
    sameCurve(drawnPath(line({ smooth: true })).points, smoothPath(zig, false));
    sameCurve(drawnPath(line({ smooth: true, closed: true })).points, smoothPath(zig, true).slice(0, -1));
    expect(drawnPath(line()).points).toEqual(zig);
    expect(drawnPath(line({ closed: true })).runs).toHaveLength(4);
  });

  it("mixes sharp and curved points, starting a new run at each sharp one", () => {
    const mixed = setPointKind(line({ smooth: true }), 1, "corner");
    expect(handlesAt(mixed, 1)).toEqual({});
    expect(drawnPath(mixed).runs).toHaveLength(2);
    expect(drawnPath({ ...mixed, closed: true }).runs).toHaveLength(1);
  });

  it("turns both handles of a smooth point together, and one of a free point alone", () => {
    const smooth = moveHandle(line({ smooth: true }), 1, "out", { x: 70, y: 90 });
    expect(smooth.points[1]!.kind).toBe("smooth");
    expect(handlesAt(smooth, 1).out).toEqual({ x: 70, y: 90 });
    inLine(smooth, 1);
    const split = moveHandle(smooth, 1, "out", { x: 40, y: 0 }, true);
    expect(split.points[1]!.kind).toBe("free");
    expect(handlesAt(split, 1).in).toEqual(handlesAt(smooth, 1).in);
    inLine(setPointKind(split, 1, "smooth"), 1);
  });

  it("pulls even handles out and carries them with the point", () => {
    const pulled = pullHandles(line(), 1, { x: 60, y: 70 });
    expect(pulled.points[1]).toMatchObject({ in: { x: 20, y: 50 }, out: { x: 60, y: 70 } });
    expect(movePoint(pulled, 1, { x: 50, y: 60 }).points[1]).toMatchObject({ in: { x: 30, y: 50 }, out: { x: 70, y: 70 } });
  });

  it("adds a point without changing the curve, and removes points down to two", () => {
    for (const closed of [false, true]) {
      const before = line({ smooth: true, closed });
      const spans = closed ? 4 : 3;
      for (let span = 0; span < spans; span += 1) {
        const after = addPointOn(before, span, 0.3);
        expect(after.points).toHaveLength(5);
        for (const p of drawnPath(after).points) expect(off(p, before)).toBeLessThan(0.2);
        for (const p of drawnPath(before).points) expect(off(p, after)).toBeLessThan(0.2);
      }
    }
    const two = removePoint(removePoint(line(), 1), 1);
    expect(two.points).toHaveLength(2);
    expect(removePoint(two, 0)).toBe(two);
  });
});

describe("paths in a rotated shape", () => {
  it("fits the box round the curve and keeps every handle where it was", () => {
    const blank: ShapeMark = { id: "p", kind: "shape", page: 1, shape: "path", x: 50, y: 50, widthPt: 30, heightPt: 20, rotation: 35 };
    const path = pullHandles(line(), 1, { x: 90, y: 160 });
    const shape = withPagePath(blank, path);
    const back = pagePath(shape);
    path.points.forEach((p, i) => {
      for (const [was, now] of [[p, back.points[i]!], [p.in, back.points[i]!.in], [p.out, back.points[i]!.out]] as const) {
        if (!was) expect(now).toBeUndefined();
        else {
          expect(now!.x).toBeCloseTo(was.x, 6);
          expect(now!.y).toBeCloseTo(was.y, 6);
        }
      }
    });
    sameCurve(shapeOutline(shape)!.points, drawnPath(path).points);
    // The curve bulges past its points, and the box holds all of it.
    const bare = shapeOutline({ ...shape, rotation: 0 })!.points;
    for (const p of bare) {
      expect(p.x).toBeGreaterThanOrEqual(shape.x - 1e-6);
      expect(p.y).toBeLessThanOrEqual(shape.y + shape.heightPt + 1e-6);
    }
  });
});

describe("freehand strokes", () => {
  it("become a few smooth points that follow the stroke", () => {
    const wave = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 30 * Math.sin(i / 25) + (i % 2 ? 0.2 : -0.2) }));
    const points = fitStroke(wave, 1);
    expect(points.length).toBeLessThan(12);
    for (const p of wave) expect(off(p, { points, closed: false })).toBeLessThan(1.5);
    expect(points.slice(1, -1).every((p) => p.kind === "smooth")).toBe(true);
  });

  it("ignore the pointer's pixel steps, and never throw a handle far away", () => {
    // A long brace-like stroke, sampled on a coarse grid as at low zoom.
    const grid = 2.25;
    const raw = Array.from({ length: 300 }, (_, i) => ({ x: 60 + 30 * Math.sin(i / 45) - 25 * Math.exp(-(((i - 220) / 25) ** 2)), y: i * 2 }));
    const seen = raw.map((p) => ({ x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid }));
    const points = fitStroke(seen, 3);
    expect(points.length).toBeLessThan(12);
    for (const p of raw) expect(off(p, { points, closed: false })).toBeLessThan(5);
    points.forEach((p, i) => {
      const reach = Math.max(...[points[i - 1], points[i + 1]].map((q) => (q ? Math.hypot(q.x - p.x, q.y - p.y) : 0)));
      for (const h of [p.in, p.out]) if (h) expect(Math.hypot(h.x - p.x, h.y - p.y)).toBeLessThan(reach * 1.2);
    });
  });

  it("keep sharp corners and straight pieces", () => {
    const box = [
      ...Array.from({ length: 40 }, (_, i) => ({ x: i * 2, y: 0 })),
      ...Array.from({ length: 40 }, (_, i) => ({ x: 80, y: i * 2 })),
    ];
    const points = fitStroke(box, 1);
    expect(points).toHaveLength(3);
    expect(points[1]!.x).toBeGreaterThan(77);
    expect(points[1]!.y).toBeLessThan(3);
    expect(points.every((p) => !p.in && !p.out)).toBe(true);
  });

  it("cope with a circle, a dot-sized wiggle and repeated samples", () => {
    const circle = Array.from({ length: 120 }, (_, i) => ({ x: 50 * Math.cos((i / 119) * 2 * Math.PI), y: 50 * Math.sin((i / 119) * 2 * Math.PI) }));
    const points = fitStroke(circle, 1);
    expect(points.length).toBeLessThan(10);
    for (const p of circle) expect(off(p, { points, closed: false })).toBeLessThan(1.5);
    const tiny = fitStroke([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 3, y: 0 }], 1);
    expect(tiny.flatMap((p) => [p.x, p.y, p.in?.x ?? 0, p.out?.y ?? 0]).every(Number.isFinite)).toBe(true);
  });
});
