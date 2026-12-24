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
});
