import { describe, expect, it } from "vitest";
import {
  DEFAULT_PANEL_WIDTH_PX,
  DEFAULT_SHARE,
  MAX_PANEL_WIDTH_PX,
  MAX_SHARE,
  MIN_PANEL_WIDTH_PX,
  MIN_SHARE,
  clampPanelWidthPx,
  clampShare,
  draggedSizePx,
  panelSides,
  readShares,
  uprightListWidthPx,
} from "./panelLayout";

describe("panelLayout", () => {
  it("keeps widths between the minimum and maximum", () => {
    expect(clampPanelWidthPx("scenes", 10)).toBe(MIN_PANEL_WIDTH_PX.scenes);
    expect(clampPanelWidthPx("properties", 10)).toBe(MIN_PANEL_WIDTH_PX.properties);
    expect(clampPanelWidthPx("scenes", 5000)).toBe(MAX_PANEL_WIDTH_PX);
    expect(clampPanelWidthPx("scenes", 333.4)).toBe(333);
    expect(clampPanelWidthPx("properties", Number.NaN)).toBe(DEFAULT_PANEL_WIDTH_PX.properties);
  });

  it("limits a panel to 40% of the window, but never below the minimum", () => {
    expect(clampPanelWidthPx("scenes", 600, 1000)).toBe(400);
    expect(clampPanelWidthPx("properties", 600, 500)).toBe(MIN_PANEL_WIDTH_PX.properties);
  });

  it("keeps room for both the takes and the script", () => {
    expect([0.5, 0, 2, undefined, Number.NaN, "wide"].map((value) => clampShare("takes", value))).toEqual([0.5, MIN_SHARE, MAX_SHARE, ...Array<number>(3).fill(DEFAULT_SHARE.takes)]);
  });

  it("gives the page two thirds of an upright window, and half on set, unless another share was picked", () => {
    expect(readShares()).toEqual({ takes: 0.6, page: 2 / 3, onSetPage: 0.5 });
    // Saved while one share was for every tab.
    expect(readShares({ takes: 0.4, page: 0.5 })).toEqual({ takes: 0.4, page: 2 / 3, onSetPage: 0.5 });
    expect(readShares({ page: 0.42 })).toMatchObject({ page: 0.42, onSetPage: 0.42 });
    expect(readShares({ page: 0.6, onSetPage: 0.45 })).toMatchObject({ page: 0.6, onSetPage: 0.45 });
  });

  it("gives the list of an upright window a third of it, and on a phone only its numbers", () => {
    expect(uprightListWidthPx(320, 768)).toEqual({ px: 261, fixed: false });
    expect(uprightListWidthPx(150, 768)).toEqual({ px: 150, fixed: false });
    expect(uprightListWidthPx(320, 390)).toEqual({ px: MIN_PANEL_WIDTH_PX.scenes, fixed: true });
  });

  it("puts Properties left and the Outliner right unless swapped", () => {
    expect(panelSides(false)).toEqual({ left: "properties", right: "scenes" });
    expect(panelSides(true)).toEqual({ left: "scenes", right: "properties" });
  });

  it("grows a part when its edge is dragged away from its side", () => {
    expect(draggedSizePx("left", 300, 100, 150)).toBe(350);
    expect(draggedSizePx("right", 300, 100, 150)).toBe(250);
    expect(draggedSizePx("right", 300, 100, 40)).toBe(360);
    expect([draggedSizePx("top", 300, 100, 150), draggedSizePx("bottom", 300, 100, 150)]).toEqual([350, 250]);
  });
});
