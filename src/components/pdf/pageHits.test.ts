import { describe, expect, it } from "vitest";
import type { TextFrame } from "../../lib/textBox";
import type { LineAnnotation } from "../../types/annotations";
import { pageHits, type OnPage } from "./pageHits";
import { barBounds, boxBetween, lineHandles, scaleBox } from "./pageParts";

const line = (id: string, ...points: [number, number][]) => ({ id, points: points.map(([x, y]) => ({ x: x / 100, y: y / 100 })) }) as LineAnnotation;
const frame = (left: number, top: number) => ({ left, top, width: 20, height: 10 }) as TextFrame;
const at = (x: number, y: number) => ({ x: x / 100, y: y / 100 });

/** A page of 100 by 100 pixels. */
const page = (more: Partial<OnPage> = {}) =>
  pageHits({
    lines: [line("back", [10, 10], [10, 90]), line("front", [12, 10], [12, 50], [40, 90])],
    labels: [{ line: { id: "front" }, frame: frame(12, 0) }],
    notes: [{ text: { id: "note" }, frame: frame(20, 5) }],
    width: 100,
    height: 100,
    reachPx: 4,
    isSmooth: () => false,
    levelOf: () => 0,
    ...more,
  });

describe("what is at a point", () => {
  it("finds the front line, and which segment of it", () => {
    expect(page().segmentAt(at(11, 30))).toMatchObject({ line: { id: "front" }, index: 0 });
    expect(page().segmentAt(at(26, 70))).toMatchObject({ line: { id: "front" }, index: 1 });
    expect(page().segmentAt(at(9, 80))).toMatchObject({ line: { id: "back" }, index: 0 });
    expect(page().segmentAt(at(70, 20))).toBeNull();
  });

  it("looks on one level only when asked", () => {
    const levelOf = (id: string) => (id === "back" ? 1 : 0);
    expect(page({ levelOf }).segmentAt(at(11, 30), 1)).toMatchObject({ line: { id: "back" } });
  });

  it("hits a smooth line along its curve", () => {
    const lines = [line("curve", [10, 10], [50, 50], [90, 10])];
    const chord = at(30, 30);
    expect(page({ lines, reachPx: 1 }).segmentAt(chord)).not.toBeNull();
    expect(page({ lines, reachPx: 1, isSmooth: () => true }).segmentAt(chord)).toBeNull();
  });

  it("puts notes before captions, and captions before lines", () => {
    const hits = page();
    expect(hits.markOn(0, at(25, 7), { x: 25, y: 7 })).toBe("note");
    expect(hits.markOn(0, at(14, 3), { x: 14, y: 3 }, "back")).toBe("front");
    expect(hits.markOn(0, at(60, 60), { x: 60, y: 60 }, "back")).toBe("back");
    expect(hits.markOn(1, at(25, 7), { x: 25, y: 7 }, "back")).toBeUndefined();
    expect([hits.isOnText({ x: 25, y: 7 }), hits.isOnText({ x: 60, y: 60 })]).toEqual([true, false]);
  });

  it("finds each mark a box touches once, also by its caption", () => {
    expect(page().inBox({ left: 14, top: 0, right: 18, bottom: 6 })).toEqual(["front"]);
    expect(page().inBox({ left: 0, top: 0, right: 100, bottom: 100 })).toEqual(["back", "front", "note"]);
    expect(page().inBox({ left: 60, top: 60, right: 90, bottom: 90 })).toEqual([]);
  });
});

describe("measures of the page layer", () => {
  it("puts line handles on the points and halfway between them", () => {
    expect(lineHandles(line("l", [10, 10], [30, 50]), 200, 100)).toEqual({ vertices: [{ x: 20, y: 10 }, { x: 60, y: 50 }], mids: [{ x: 40, y: 30 }] });
  });

  it("makes a box whichever way it is dragged", () => {
    const box = boxBetween({ x: 8, y: 2 }, { x: 4, y: 6 });
    expect(box).toEqual({ left: 4, top: 2, right: 8, bottom: 6 });
    expect(scaleBox(box, 0.5)).toEqual({ left: 2, top: 1, right: 4, bottom: 3 });
  });

  it("has nowhere for the action bar without marks", () => {
    expect(barBounds({} as never, {} as never, [], 1)).toBeNull();
  });
});
