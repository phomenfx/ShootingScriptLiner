import { describe, expect, it } from "vitest";
import { legacyLine, lineToV2 } from "../legacy/legacyView";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { pageSizeLabel, rulerTicks } from "../lib/ruler";
import { alignShifts, distributeShifts, guidesFor, linesOf, snapShift, type Placed } from "./arrange";
import { createProject } from "./defaults";
import { addMarks, putGuide, removeGuides } from "./edits";
import { restack, stackOrder } from "./stacking";
import type { LineMark, Mark } from "./types";

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
const shape = (id: string, more: object = {}) => ({ id, kind: "shape", page: 1, shape: "rectangle", x: 0, y: 0, widthPt: 5, heightPt: 5, rotation: 0, ...more }) as Mark;
const image = (id: string) => ({ id, kind: "image", page: 1, x: 0, y: 0, widthPt: 5, assetId: "a" }) as Mark;
const line = (id: string) => {
  const d = createProject().settings.markDefaults.line;
  return { id, kind: "line", page: 1, points: [{ x: 0, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 90 }], stroke: d.stroke, start: d.start, end: d.end, caption: { show: true, style: d.caption } } as unknown as LineMark;
};
const withMarks = (...marks: Mark[]) => ({ ...createProject(), marks });
const order = (p: { marks: Mark[] }) => stackOrder(p.marks).map((m) => m.id).join("");

describe("front and back order", () => {
  it("keeps the usual order until something is moved", () => {
    expect(order(withMarks(line("l"), shape("s"), image("i")))).toBe("isl");
  });

  it("moves across kinds, and back again", () => {
    let p = withMarks(image("i"), shape("s"), line("l"));
    p = restack(["i"], "front")(p);
    expect(order(p)).toBe("sli");
    p = restack(["i"], "back")(p);
    expect(order(p)).toBe("isl");
    p = restack(["l"], "back")(p);
    expect(order(p)).toBe("lis");
  });

  it("changes nothing when already there, and keeps numbers small", () => {
    const p = withMarks(shape("s"), line("l"));
    expect(restack(["l"], "front")(p)).toBe(p);
    let q = p;
    for (let i = 0; i < 20; i += 1) q = restack([i % 2 ? "l" : "s"], "front")(q);
    expect(order(q)).toBe("sl");
    expect(Math.max(...q.marks.map((m) => m.level ?? 0))).toBeLessThan(3);
  });

  it("keeps the picked marks' own order, other pages and highlights out of it", () => {
    const far = shape("f", { page: 2 });
    const p = withMarks(shape("a"), shape("b"), line("l"), far, shape("h", { shape: "highlight" }));
    const q = restack(["a", "b", "h"], "front")(p);
    expect(order({ marks: q.marks.filter((m) => m.page === 1 && m.id !== "h") })).toBe("lab");
    expect(q.marks[3]).toBe(far);
    expect(q.marks[4]!.level).toBeUndefined();
  });

  it("puts new marks over one brought to the front", () => {
    const p = addMarks([line("n")])(restack(["s"], "front")(withMarks(shape("s"), line("l"))));
    expect(order(p)).toBe("lsn");
  });

  it("is saved, with guide lines", () => {
    const p = putGuide({ id: "g", axis: "x", at: 72, page: 2 })(restack(["s"], "front")(withMarks(shape("s"), line("l"))));
    const { project } = readProjectJson(serializeProject(p));
    expect(order(project)).toBe("ls");
    expect(project.guides).toEqual([{ id: "g", axis: "x", at: 72, page: 2 }]);
    expect(removeGuides("g")(project).guides).toBeUndefined();
  });
});

it("a line keeps its smoothness, lock and order when a point is dragged", () => {
  const p = createProject();
  const base = { ...line("l"), smooth: true, locked: true, level: 2 };
  expect(lineToV2(legacyLine(base, p), p, base)).toMatchObject({ smooth: true, locked: true, level: 2 });
});

describe("lining up", () => {
  const items: Placed[] = [
    { id: "a", box: box(10, 0, 10, 10) },
    { id: "b", box: box(50, 30, 20, 10) },
    { id: "c", box: box(100, 90, 0, 40) },
  ];

  it("aligns to the outer edge or the shared center", () => {
    expect([...alignShifts(items, "left")]).toEqual([["b", { dx: -40, dy: 0 }], ["c", { dx: -90, dy: 0 }]]);
    expect(alignShifts(items, "middle").get("a")).toEqual({ dx: 0, dy: 60 });
  });

  it("aligns to locked marks, which stay", () => {
    const locked = items.map((i) => (i.id === "b" ? { ...i, locked: true } : i));
    expect([...alignShifts(locked, "left")]).toEqual([["a", { dx: 40, dy: 0 }], ["c", { dx: -50, dy: 0 }]]);
  });

  it("makes the gaps equal and leaves the ends", () => {
    expect([...distributeShifts(items, "x")]).toEqual([["b", { dx: 0, dy: 0 }]].filter(([, s]) => (s as { dx: number }).dx !== 0));
    const off = items.map((i) => (i.id === "b" ? { ...i, box: box(30, 0, 20, 10) } : i));
    expect([...distributeShifts(off, "x")]).toEqual([["b", { dx: 20, dy: 0 }]]);
    expect(distributeShifts(items.slice(0, 2), "x").size).toBe(0);
  });

  it("pulls a box into line only when close, and shows where they meet", () => {
    const targets = linesOf(box(100, 100, 50, 50));
    expect(snapShift(box(103, 300, 30, 20), targets, 4)).toEqual({ dx: -3, dy: 0 });
    expect(snapShift(box(110, 300, 5, 20), targets, 4)).toEqual({ dx: 0, dy: 0 });
    expect(guidesFor(box(100, 300, 20, 20), targets)).toEqual([{ axis: "x", at: 100, from: 100, to: 320 }]);
  });
});

describe("rulers", () => {
  const labels = (scale: number, unit: "pt" | "in" | "mm" | "cm") => rulerTicks(612, scale, unit).flatMap((t) => t.label ?? []);

  it("measures real paper: letter is 8.5 by 11 inches, A4 is 210 by 297 mm", () => {
    expect(pageSizeLabel(612, 792, "in")).toBe("8.5 × 11 in");
    expect(pageSizeLabel(595.276, 841.89, "mm")).toBe("210 × 297 mm");
    expect(pageSizeLabel(595.276, 841.89, "cm")).toBe("21 × 29.7 cm");
    // The last tick lands exactly on the paper's edge, at any zoom.
    for (const scale of [0.4, 0.84, 1, 2.3, 5]) {
      const across = rulerTicks(612, scale, "in");
      const down = rulerTicks(792, scale, "in");
      expect(across[across.length - 1]!.px).toBeCloseTo(612 * scale);
      expect(down[down.length - 1]).toMatchObject({ px: expect.closeTo(792 * scale) });
    }
  });

  it("numbers follow the unit and thin out as you zoom out", () => {
    expect(labels(1, "in")).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(labels(3, "in").slice(0, 3)).toEqual(["0", "1", "2"]);
    expect(labels(1, "cm").slice(-1)).toEqual(["21"]);
    expect(labels(1, "pt").slice(0, 3)).toEqual(["0", "50", "100"]);
  });
});
