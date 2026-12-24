import { describe, expect, it } from "vitest";
import { placeOf, scrollFor, type PlacedRow } from "./keepPlace";

/** Scene s1 with shots a, b, c, then s2 with d, e; rows of one height, scrolled by `scroll`. */
const rows = (size: number, scroll = 0): PlacedRow[] =>
  ["s1", "a", "b", "c", "s2", "d", "e"].map((id, i) => ({
    id,
    sceneId: id.startsWith("s") ? undefined : i < 4 ? "s1" : "s2",
    top: i * size - scroll,
    bottom: (i + 1) * size - scroll,
  }));

describe("keeping your place between List and Table", () => {
  it("comes back to the selected shot at the same height", () => {
    const place = placeOf(rows(50, 100), 200, "c");
    expect(place).toEqual({ id: "c", sceneId: "s1", offset: 50, selectedId: "c" });
    // In rows of 30, c starts at 90: scrolling 40 puts it 50 down again.
    expect(scrollFor(place, rows(30), 200, "c")).toBe(40);
  });

  it("uses the first shot in view when the selected one is scrolled away", () => {
    expect(placeOf(rows(50, 160), 150, "a")).toMatchObject({ id: "s2", offset: 40 });
    expect(placeOf(rows(50, 150), 150)).toMatchObject({ id: "c", offset: 0 });
  });

  it("keeps the row in view when the other view is shorter", () => {
    expect(scrollFor({ id: "d", offset: 400 }, rows(30), 100)).toBe(150 - 70);
  });

  it("falls back to the scene when its shots are folded away", () => {
    const folded = rows(30).filter((r) => r.id !== "d" && r.id !== "e");
    expect(scrollFor({ id: "e", sceneId: "s2", offset: 0 }, folded, 100)).toBe(120);
    expect(scrollFor({ id: "gone", offset: 0 }, folded, 100)).toBe(0);
    expect(scrollFor(null, folded, 100)).toBe(0);
  });

  it("goes to a shot selected since then", () => {
    expect(scrollFor({ id: "a", offset: 0, selectedId: "a" }, rows(30), 90, "e")).toBe(180 - 30);
  });
});
