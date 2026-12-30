import { describe, expect, it } from "vitest";
import { cutBox, cutSize, gridBoxes, gridOf, seenFrom } from "./boardCut";
import { findBoxes, inReadingOrder, type Quad } from "./findBoxes";

const rect = (x: number, y: number, w: number, h: number): Quad => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** A page of paper with box outlines on it, which may lean or have gaps. */
function paper(w: number, h: number, boxes: Quad[], { thick = 2, gap = 0 } = {}): Uint8Array {
  const gray = new Uint8Array(w * h).fill(235);
  for (const quad of boxes)
    quad.forEach(([x0, y0], i) => {
      const [x1, y1] = quad[(i + 1) % 4]!;
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
      for (let s = 0; s <= steps; s += 1) {
        if (gap && Math.abs(s - steps / 2) < gap / 2) continue;
        const [x, y] = [Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps)];
        for (let dy = 0; dy < thick; dy += 1) for (let dx = 0; dx < thick; dx += 1) gray[(y + dy) * w + x + dx] = 40;
      }
    });
  return gray;
}

/** The farthest any corner is from where it should be. */
const off = (found: Quad[], wanted: Quad[]) => Math.max(...found.flatMap((quad, i) => quad.map(([x, y], c) => Math.hypot(x - wanted[i]![c]![0], y - wanted[i]![c]![1]))));

describe("finding the boxes on a page", () => {
  const sheet = Array.from({ length: 12 }, (_, i) => rect(40 + (i % 6) * 140, 60 + Math.floor(i / 6) * 150, 120, 70));

  it("finds every box, in reading order", async () => {
    const found = await findBoxes(paper(900, 640, sheet), 900, 640);
    expect(found).toHaveLength(12);
    expect(off(found, sheet)).toBeLessThan(5);
  });

  it("finds leaning boxes with gaps in their lines", async () => {
    const leaning = sheet.map((quad) => quad.map(([x, y]) => [x + y * 0.05, y + x * 0.04]) as Quad);
    const found = await findBoxes(paper(960, 700, leaning, { gap: 9 }), 960, 700);
    expect(found).toHaveLength(12);
    expect(off(found, leaning)).toBeLessThan(8);
  });

  it("finds nothing on an empty page", async () => {
    expect(await findBoxes(paper(600, 800, []), 600, 800)).toEqual([]);
  });

  it("reads rows from the top, each from the left", () => {
    const [a, b, c] = [rect(10, 14, 50, 40), rect(100, 10, 50, 40), rect(10, 90, 50, 40)];
    expect(inReadingOrder([c, b, a])).toEqual([a, b, c]);
  });
});

describe("a grid of boxes", () => {
  it("fills its area, and is read back from the boxes", () => {
    const grid = { across: 6, down: 2, gapAcross: 2, gapDown: 8 };
    const area = rect(100, 50, 1000, 500);
    const boxes = gridBoxes(area, grid);
    expect(boxes).toHaveLength(12);
    expect(boxes[0]![0]).toEqual([100, 50]);
    expect(boxes[11]![2]![0]).toBeCloseTo(1100);
    expect(boxes[11]![2]![1]).toBeCloseTo(550);
    expect(boxes[1]![0]![0] - boxes[0]![1]![0]).toBeCloseTo(20);
    const back = gridOf(boxes)!;
    expect(back.grid).toEqual(grid);
    expect(off([back.area], [area])).toBeLessThan(0.001);
    expect(gridOf([area])).toBeNull();
    expect(gridBoxes(area, { across: 12, down: 1, gapAcross: 30, gapDown: 0 })).toEqual([]);
  });
});

describe("cutting a drawing out", () => {
  it("keeps the corners of a box seen at an angle", () => {
    const box: Quad = [[10, 12], [90, 5], [100, 70], [4, 60]];
    const place = seenFrom(box);
    const corners = [place(0, 0), place(1, 0), place(1, 1), place(0, 1)] as Quad;
    expect(off([corners], [box])).toBeLessThan(0.001);
  });

  it("copies an upright box as it is", () => {
    const [width, height] = [40, 30];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) data.set([i % width, Math.floor(i / width), 7, 255], i * 4);
    const box = rect(5, 6, 20, 10);
    expect(cutSize(box)).toEqual({ width: 20, height: 10 });
    const cut = cutBox({ data, width, height }, box);
    expect([...cut.data.subarray(0, 4)]).toEqual([5, 6, 7, 255]);
    expect([...cut.data.subarray(-4)]).toEqual([24, 15, 7, 255]);
  });
});
