import { describe, expect, it } from "vitest";
import { headsFor } from "./menuAim";

describe("the mouse and a side menu", () => {
  const right = { left: 200, right: 400, top: 50, bottom: 250 };
  const from = { x: 100, y: 60 };

  it("heads for it anywhere between its near corners", () => {
    expect(headsFor(from, { x: 110, y: 60 }, right)).toBe(true);
    expect(headsFor(from, { x: 106, y: 71 }, right)).toBe(true);
    expect(headsFor(from, { x: 150, y: 140 }, right)).toBe(true);
  });

  it("doesn't when it goes down the rows, past a corner or away", () => {
    expect(headsFor(from, { x: 100, y: 70 }, right)).toBe(false);
    expect(headsFor(from, { x: 102, y: 70 }, right)).toBe(false);
    expect(headsFor(from, { x: 108, y: 50 }, right)).toBe(false);
    expect(headsFor(from, { x: 90, y: 62 }, right)).toBe(false);
  });

  it("works for one on the left", () => {
    const left = { left: 0, right: 80, top: 50, bottom: 250 };
    expect(headsFor({ x: 180, y: 60 }, { x: 170, y: 70 }, left)).toBe(true);
    expect(headsFor({ x: 180, y: 60 }, { x: 190, y: 70 }, left)).toBe(false);
  });
});
