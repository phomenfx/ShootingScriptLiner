import type { ClientRect } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { scheduleCollision } from "./dndCollision";

const rect = (top: number, height: number): ClientRect => ({ top, height, left: 0, width: 100, right: 100, bottom: top + height });
/** Two days of 100, each with a row in its middle. */
const PLACES = { one: ["day", rect(0, 100)], a: ["row", rect(40, 20)], two: ["day", rect(100, 100)], b: ["row", rect(140, 20)] } as const;

/** `inSight` is where the table that scrolls is on the screen. */
function over(type: "day" | "items", y: number, inSight = rect(0, 1000)): unknown[] {
  const places = Object.entries(PLACES);
  const node = { current: { parentElement: { closest: () => ({ getBoundingClientRect: () => inSight }) } } };
  const args = {
    active: { id: "dragged", data: { current: { type } } },
    collisionRect: rect(y, 1),
    droppableRects: new Map(places.map(([id, [, box]]) => [id, box])),
    droppableContainers: places.map(([id, [kind, box]]) => ({ id, node, data: { current: { type: kind } }, rect: { current: box } })),
    pointerCoordinates: { x: 50, y },
  };
  return scheduleCollision(args as unknown as Parameters<typeof scheduleCollision>[0]).map((hit) => hit.id);
}

describe("dropping on the schedule", () => {
  it("is on the row under the pointer, or else on the day", () => {
    expect(over("items", 50)).toEqual(["a"]);
    expect(over("items", 10)).toEqual(["one"]);
    expect(over("items", 150)).toEqual(["b"]);
    expect(over("items", 900)).toEqual([]);
  });

  it("is not on a row that is scrolled out of sight, behind another panel", () => {
    expect(over("items", 150, rect(0, 120))).toEqual([]);
    expect(over("items", 50, rect(0, 120))).toEqual(["a"]);
  });

  it("is on a day when a day is dragged", () => {
    expect(over("day", 50)).toEqual(["one"]);
    expect(over("day", 150)).toEqual(["two"]);
  });
});
