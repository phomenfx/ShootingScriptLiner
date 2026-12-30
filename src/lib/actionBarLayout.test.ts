import { describe, expect, it } from "vitest";
import { actionBarPosition, shiftActionBar } from "./actionBarLayout";

describe("shiftActionBar", () => {
  it("keeps a dragged bar on the page", () => {
    const placed = shiftActionBar({ left: 20, top: 20 }, { x: -100, y: 500 }, 200, 100, 40, 20);
    expect(placed.left).toBe(4);
    expect(placed.top).toBe(76);
  });

  it("follows the drag when there is room", () => {
    expect(shiftActionBar({ left: 40, top: 30 }, { x: 12, y: -8 }, 400, 400)).toEqual({
      left: 52,
      top: 22,
    });
  });
});

describe("actionBarPosition", () => {
  const at = (left: number, top: number, right: number, bottom: number) => actionBarPosition({ left, top, right, bottom }, 400, 500, 250, 32);

  it("sits beside a mark, and under or over one too wide for that", () => {
    expect(at(20, 50, 100, 90)).toEqual({ left: 108, top: 50 });
    expect(at(300, 50, 380, 90)).toEqual({ left: 42, top: 50 });
    expect(at(30, 50, 370, 90)).toEqual({ left: 30, top: 102 });
    expect(at(30, 400, 370, 480)).toEqual({ left: 30, top: 334 });
  });

  it("goes to the side with nothing under it, or the least", () => {
    const mark = { left: 280, top: 200, right: 300, bottom: 240 };
    const box = (left: number, top: number, right: number, bottom: number, weight = 1) => ({ left, top, right, bottom, weight });
    const spot = (...obstacles: ReturnType<typeof box>[]) => actionBarPosition(mark, 600, 500, 250, 32, obstacles);
    const [right, left, under, over] = [box(320, 210, 500, 220), box(50, 210, 250, 220), box(290, 260, 320, 270), box(290, 140, 320, 150)];
    expect(spot()).toEqual({ left: 308, top: 200 });
    expect(spot(right)).toEqual({ left: 22, top: 200 });
    expect(spot(right, left)).toEqual({ left: 280, top: 252 });
    expect(spot(right, left, under)).toEqual({ left: 280, top: 134 });
    expect(spot({ ...right, weight: 4 }, left, { ...under, weight: 4 }, { ...over, weight: 4 })).toEqual({ left: 22, top: 200 });
    // Nothing better anywhere: the usual side.
    expect(spot(right, left, under, over)).toEqual({ left: 308, top: 200 });
  });
});
