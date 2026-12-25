import { describe, expect, it } from "vitest";
import { copyMarks } from "../model/edits";
import type { Mark, ShapeMark } from "../model/types";
import { planParts } from "./planDrawing";
import { facing, followItems, endsOf, newPlanItem, positionsOf, stopAt, tiedItems, withoutStop, withPosition, withStop, withTies, type PlanKind } from "./planItems";
import { shapeCenter } from "./shapeGeometry";

const page = { widthPt: 792, heightPt: 612 };
const at = (kind: PlanKind, id: string, x: number, y: number, marks: Mark[] = []): ShapeMark => ({ ...newPlanItem(kind, 1, { x, y }, marks), id });
const texts = (shape: ShapeMark) => planParts(shape, "#123456").flatMap((part) => ("text" in part ? [part.text] : []));

describe("positions", () => {
  it("cameras, actors, lights and furniture go from one to the next, numbered", () => {
    for (const kind of ["camera", "actor", "light", "furniture"] as const) {
      const two = withPosition(at(kind, "x", 100, 100), 0, { x: 300, y: 100 });
      expect(positionsOf(two).map(shapeCenter)).toEqual([{ x: 100, y: 100 }, { x: 300, y: 100 }]);
      expect(texts(two).join(" ")).toMatch(/1/);
      expect(texts(two).join(" ")).toMatch(/2/);
      expect(stopAt(two, { x: 302, y: 98 }, 0)).toBe(0);
      expect(stopAt(two, { x: 200, y: 100 }, 0)).toBe(-1);
    }
    expect(positionsOf(withPosition(at("wall", "w", 100, 100), 0, { x: 300, y: 100 }))).toHaveLength(1);
  });

  it("one can come between two others, turn by itself and be taken out", () => {
    const camera = withPosition(withPosition(at("camera", "c", 100, 100), 0, { x: 300, y: 100 }), 0, { x: 200, y: 50 });
    expect(camera.plan!.stops!.map((stop) => stop.x)).toEqual([200, 300]);
    const turned = withStop({ ...camera, rotation: 10 }, 0, { rotation: 90 });
    // The one after faces the same way until it is turned too.
    expect(positionsOf(turned).map((one) => one.rotation)).toEqual([10, 90, 90]);
    expect(withoutStop(turned, 0).plan!.stops).toEqual([{ x: 300, y: 100 }]);
    expect(withoutStop(withoutStop(turned, 0), 0).plan).not.toHaveProperty("stops");
  });

  it("a later position is dashed, with half as much of its cone", () => {
    const parts = planParts(withPosition(at("camera", "c", 100, 100), 0, { x: 300, y: 100 }), "#123456");
    const cones = parts.flatMap((part) => ("points" in part && part.opacity ? [part.opacity] : []));
    expect(cones).toEqual([0.08, 0.16]);
    expect(parts.filter((part) => "points" in part && part.dash?.[0] === 4)).toHaveLength(1);
  });
});

describe("arrows between items", () => {
  const [a, b] = [at("actor", "a", 100, 100), at("camera", "b", 400, 100)];
  const arrow = withTies(at("move", "m", 250, 300), { from: "a", to: "b" });
  const ends = (marks: Mark[]) => endsOf(followItems(marks, page).find((mark) => mark.id === "m") as ShapeMark);

  it("run from one to the other, short of both, and leave from the last position", () => {
    const [p, q] = ends([a, b, arrow]);
    expect([p.x, p.y]).toEqual([expect.closeTo(125.5), expect.closeTo(100)]);
    expect([q.x, q.y]).toEqual([expect.closeTo(384), expect.closeTo(100)]);
    expect(ends([withPosition(a, 0, { x: 400, y: 400 }), b, arrow])[0].x).toBeCloseTo(400);
  });

  it("keep the end that isn't tied where it was drawn", () => {
    const free = endsOf(arrow)[1];
    const [, q] = ends([a, withTies(arrow, { from: "a" })]);
    expect(q.x).toBeCloseTo(free.x);
    expect(q.y).toBeCloseTo(free.y);
  });

  it("are tied to the copies when copied with their items, and to nothing when copied alone", () => {
    const [a2, b2, m2] = copyMarks([a, b, arrow]);
    expect((m2 as ShapeMark).plan!.ties).toEqual({ from: a2!.id, to: b2!.id });
    expect((copyMarks([arrow])[0] as ShapeMark).plan).not.toHaveProperty("ties");
    expect(tiedItems([a, { ...b, id: "own", from: "b" }], arrow).to!.id).toBe("own");
  });
});

it("a camera over the 180° line gets an exclamation point beside it, and keeps its caption", () => {
  const words = (over: boolean) => planParts({ ...at("camera", "c", 100, 100), rotation: 90 }, "#123456", { caption: "1A", over }).flatMap((part) => ("text" in part ? [part] : []));
  expect(words(false).map((part) => part.text)).toEqual(["A", "1A"]);
  expect(words(true).map((part) => part.text)).toEqual(["!", "A", "1A"]);
  expect(words(true)[0]!.at).toEqual({ x: 123, y: 100 });
});

it("a new camera faces the nearest actor, else into the room", () => {
  expect(facing([], { x: 50, y: 50 })).toBe(0);
  expect(facing([at("actor", "a", 300, 50), at("actor", "b", 700, 50)], { x: 50, y: 50 })).toBe(90);
  expect(facing([at("wall", "w", 100, 400), at("wall", "v", 100, 200)], { x: 100, y: 100 })).toBe(180);
});
