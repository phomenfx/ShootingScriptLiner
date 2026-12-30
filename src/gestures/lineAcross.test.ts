import { describe, expect, it } from "vitest";
import { linePieces } from "./lineAcross";

const INSET = 18 / 792;
const pieces = (from: [number, number, number], to: [number, number, number]) =>
  linePieces({ page: from[0], x: from[1], y: from[2] }, { page: to[0], x: to[1], y: to[2] }, () => 792).map(({ page, points: [a, b], marginContinuation }) => [page, a.x, a.y, b.x, b.y, marginContinuation]);

describe("a line over several pages", () => {
  it("gets a piece on each page it crosses, as far as the page's edge", () => {
    expect(pieces([3, 0.2, 0.6], [5, 0.2, 0.3])).toEqual([
      [3, 0.2, 0.6, 0.2, 1 - INSET, "bottom"],
      [4, 0.2, INSET, 0.2, 1 - INSET, "top"],
      [5, 0.2, INSET, 0.2, 0.3, "top"],
    ]);
  });

  it("reads down the script when drawn upward, and goes to the pointer's place on a page beside it", () => {
    expect(pieces([3, 0.2, 0.4], [2, 0.7, 0.9])).toEqual([
      [2, 0.7, 0.9, 0.7, 1 - INSET, "bottom"],
      [3, 0.2, INSET, 0.2, 0.4, "top"],
    ]);
  });

  it("leaves out a page it only just reached", () => {
    expect(pieces([3, 0.2, 0.6], [4, 0.2, 0]).map(([page]) => page)).toEqual([3]);
  });
});
