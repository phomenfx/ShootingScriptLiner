import { describe, expect, it } from "vitest";
import type { Mark, PlanScale, ShapeMark } from "../model/types";
import type { Point } from "./geometry";
import { alongWall, endsOf, newPlanItem, withEnds } from "./planItems";
import { formatRoom, formatSize, parseSize, PLAN_SCALES, scaleSlider } from "./planSizes";
import { createProject } from "../model/defaults";
import { carry, closedWalls, cornerNear, isJoined, pushWall, removeCorner, replaceWalls, resizeWall, roomSize, splitWall, roomWalls, usualRoom, wallOf, wallSizes, withOpenings } from "./planWalls";
import { shapeCenter } from "./shapeGeometry";

const FT: PlanScale = { unit: "ft", pt: 18 };
const M: PlanScale = { unit: "m", pt: 36 };
const at = (x: number, y: number): Point => ({ x, y });
const wall = (id: string, a: Point, b: Point): ShapeMark => ({ ...withEnds(newPlanItem("wall", 1, a, []), a, b), id });
const put = (kind: "door" | "window", id: string, marks: Mark[], p: Point): ShapeMark => ({ ...alongWall(marks, newPlanItem(kind, 1, p, []), p, 10), id });
/** Top, right, bottom, left, from (100, 100) to (300, 260). */
const room = (): ShapeMark[] => roomWalls("square", 1, at(100, 100), at(300, 260), []).map((one, i) => ({ ...one, id: ["top", "right", "bottom", "left"][i]! }));
const get = (marks: Mark[], id: string) => marks.find((mark) => mark.id === id) as ShapeMark;
const ends = (marks: Mark[], id: string) => endsOf(get(marks, id)).map((p) => [Math.round(p.x * 100) / 100 + 0, Math.round(p.y * 100) / 100 + 0]);
const swap = (marks: Mark[], ...next: ShapeMark[]) => carry(marks, marks.map((mark) => next.find((one) => one.id === mark.id) ?? mark));
const push = (marks: Mark[], id: string, x: number, y: number, how: "drag" | "nudge" = "drag") => {
  const { walls, still } = pushWall(marks, get(marks, id), at(x, y), { how });
  return carry(marks, replaceWalls(walls)({ ...createProject(), marks }).marks, { still });
};

describe("joined walls", () => {
  it("pushing a wall stretches its neighbors, and it only goes sideways", () => {
    const next = push(room(), "right", 40, 25);
    expect(ends(next, "right")).toEqual([[340, 100], [340, 260]]);
    expect(ends(next, "top")).toEqual([[100, 100], [340, 100]]);
    expect(ends(next, "bottom")).toEqual([[340, 260], [100, 260]]);
    expect(get(next, "left")).toBe(get(next, "left"));
  });

  it("untouched walls stay the very same", () => {
    const marks = room();
    expect(get(push(marks, "right", 40, 0), "left")).toBe(get(marks, "left"));
  });

  it("dragging a corner takes both walls, or one when it is pulled away", () => {
    const marks = room();
    const top = withEnds(get(marks, "top"), at(100, 100), at(330, 80));
    expect(ends(swap(marks, top), "right")).toEqual([[330, 80], [300, 260]]);
    const alone = carry(marks, marks.map((mark) => (mark.id === "top" ? top : mark)), { walls: false });
    expect(get(alone, "right")).toBe(get(marks, "right"));
  });

  it("a wall ending partway along another keeps reaching it", () => {
    const marks = [...room(), wall("mid", at(200, 100), at(200, 260))];
    const next = push(marks, "bottom", 0, 50);
    expect(ends(next, "mid")).toEqual([[200, 100], [200, 310]]);
    // It slides between the walls it ends on.
    expect(ends(push(marks, "mid", 30, 12), "mid")).toEqual([[230, 100], [230, 260]]);
    expect(isJoined(marks, get(marks, "mid"))).toBe(true);
  });

  it("slides along slanted neighbors", () => {
    const marks = [wall("a", at(0, 0), at(100, 0)), wall("b", at(100, 0), at(200, 100))];
    expect(ends(push(marks, "a", 0, 20), "a")).toEqual([[0, 20], [120, 20]]);
  });

  it("a wall that carries on along the next room moves in one straight line", () => {
    const first = room();
    const marks = [...first, ...roomWalls("square", 1, at(300, 100), at(400, 260), first).map((one, i) => ({ ...one, id: `next${i}` }))];
    const next = push(marks, "top", 0, -20);
    expect(ends(next, "top")).toEqual([[100, 80], [300, 80]]);
    expect(ends(next, "next0")).toEqual([[300, 80], [400, 80]]);
    expect(ends(next, "right")).toEqual([[300, 80], [300, 260]]);
  });

  it("a locked wall stays", () => {
    const marks = room().map((one) => (one.id === "top" ? { ...one, locked: true } : one));
    expect(get(push(marks, "right", 40, 0), "top")).toBe(get(marks, "top"));
  });

  it("walls not joined are free", () => {
    expect(isJoined([wall("a", at(0, 0), at(100, 0))], wall("a", at(0, 0), at(100, 0)))).toBe(false);
  });
});

describe("doors and windows in walls", () => {
  const withDoor = (x: number) => {
    const marks = room();
    return [...marks, put("door", "door", marks, at(x, 102))];
  };

  it("a door keeps its distance from the nearer corner", () => {
    const near = withDoor(150);
    expect(shapeCenter(get(push(near, "right", 60, 0), "door")).x).toBeCloseTo(150);
    expect(shapeCenter(get(push(near, "left", -60, 0), "door")).x).toBeCloseTo(90);
    expect(shapeCenter(get(push(withDoor(260), "right", 60, 0), "door")).x).toBeCloseTo(320);
    expect(shapeCenter(get(push(near, "top", 0, -30), "door")).y).toBeCloseTo(70);
  });

  it("one in the middle stays in the middle", () => {
    expect(shapeCenter(get(push(withDoor(200), "right", 60, 0), "door")).x).toBeCloseTo(230);
  });

  it("follows a wall that turns, and never sticks out of a short one", () => {
    const marks = withDoor(150);
    const turned = swap(marks, withEnds(get(marks, "top"), at(100, 100), at(300, 200)));
    expect(wallOf(turned, get(turned, "door"))?.id).toBe("top");
    const short = push(marks, "right", -170, 0);
    expect(get(short, "door").widthPt).toBeCloseTo(30);
  });

  it("keeps facing the way it did when it is put in another wall", () => {
    const marks = room();
    const turned = { ...newPlanItem("door", 1, at(200, 100), []), rotation: 180 };
    expect(Math.round(alongWall(marks, turned, at(200, 100), 10).rotation)).toBe(180);
  });

  it("goes with its wall when that is deleted, unless it is locked", () => {
    const marks = withDoor(150);
    expect(withOpenings(marks, ["top"])).toEqual(["top", "door"]);
    expect(withOpenings(marks, ["left"])).toEqual(["left"]);
    expect(withOpenings(marks.map((mark) => (mark.id === "door" ? { ...mark, locked: true } : mark)), ["top"])).toEqual(["top"]);
  });
});

describe("corners added on a wall", () => {
  /** The room's top cut at x = 200, then its right part cut again at 260: `top`, `mid`, `end`. */
  const cut = () => {
    const once = splitWall(room(), "top", at(200, 103))!;
    const marks = once.marks.map((mark) => (mark.id === once.parts[1].id ? { ...mark, id: "mid" } : mark));
    const twice = splitWall(marks, "mid", at(260, 100))!;
    return twice.marks.map((mark) => (mark.id === twice.parts[1].id ? { ...mark, id: "end" } : mark));
  };
  const news = (marks: Mark[]) => marks.filter((mark) => !["top", "mid", "end", "right", "bottom", "left"].includes(mark.id));

  it("cuts the wall where it was clicked", () => {
    const marks = cut();
    expect([ends(marks, "top"), ends(marks, "mid"), ends(marks, "end")]).toEqual([[[100, 100], [200, 100]], [[200, 100], [260, 100]], [[260, 100], [300, 100]]]);
    expect(wallSizes(marks).get("mid")!.length).toBeCloseTo(60);
  });

  it("the part in the middle steps out with a wall on each side, and the rest stays", () => {
    const marks = cut();
    const next = push(marks, "mid", 5, -40);
    expect(ends(next, "mid")).toEqual([[200, 60], [260, 60]]);
    expect(news(next).map((one) => ends(next, one.id))).toEqual([[[200, 100], [200, 60]], [[260, 100], [260, 60]]]);
    for (const id of ["top", "end", "left", "right"]) expect(get(next, id)).toBe(get(marks, id));
  });

  it("a part at the end takes the corner of the room along", () => {
    const next = push(cut(), "end", 0, -40);
    expect(ends(next, "right")).toEqual([[300, 60], [300, 260]]);
    expect(news(next)).toHaveLength(1);
  });

  it("pushed out once, it goes on and comes back level without its sides", () => {
    const out = push(cut(), "mid", 0, -40);
    const more = push(out, "mid", 0, 60);
    expect(ends(more, "mid")).toEqual([[200, 120], [260, 120]]);
    expect(news(more)).toHaveLength(2);
    const level = push(out, "mid", 0, 37);
    expect(ends(level, "mid")).toEqual([[200, 100], [260, 100]]);
    expect(closedWalls(out, level)).toEqual(news(out).map((one) => one.id));
  });

  it("no step is shallower than the wall is thick, with the pointer or the arrow keys", () => {
    const marks = cut();
    expect(ends(push(marks, "mid", 0, -3), "mid")[0]).toEqual([200, 100]);
    expect(news(push(marks, "mid", 0, -3))).toHaveLength(0);
    expect(ends(push(marks, "mid", 0, -5), "mid")[0]).toEqual([200, 92]);
    const out = push(marks, "mid", 0, -1, "nudge");
    expect(ends(out, "mid")[0]).toEqual([200, 92]);
    expect(ends(push(out, "mid", 0, -1, "nudge"), "mid")[0]).toEqual([200, 91]);
    expect(ends(push(out, "mid", 0, 1, "nudge"), "mid")[0]).toEqual([200, 100]);
  });

  it("typing the length of a side wall keeps a cut wall straight", () => {
    const next = resizeWall(cut().map((mark) => (mark.id === "bottom" ? { ...mark, locked: true } : mark)), "left", 172);
    expect(news(next)).toHaveLength(0);
    for (const id of ["top", "mid", "end"]) expect(ends(next, id).map(([, y]) => y)).toEqual([80, 80]);
  });

  it("doesn't cut through a door, or a wall that is too short or locked", () => {
    const marks = room();
    const door = put("door", "door", marks, at(200, 100));
    const next = splitWall([...marks, door], "top", at(195, 100))!;
    expect(endsOf(next.parts[0])[1].x).toBeCloseTo(173);
    expect(wallOf(next.marks, door)?.id).toBe(next.parts[1].id);
    expect(splitWall([wall("a", at(0, 0), at(20, 0))], "a", at(10, 0))).toBeNull();
    expect(splitWall([{ ...wall("a", at(0, 0), at(200, 0)), locked: true }], "a", at(10, 0))).toBeNull();
  });

  it("taking a corner out makes one straight wall, with its doors where they were", () => {
    const marks = cut();
    const door = put("door", "door", marks, at(140, 100));
    const all = [...marks, door];
    const corner = cornerNear(all, get(all, "top"), at(199, 101), 5)!;
    const next = removeCorner(all, get(all, "top"), corner);
    expect(get(next, "mid")).toBeUndefined();
    expect(ends(next, "top")).toEqual([[100, 100], [260, 100]]);
    expect(shapeCenter(get(next, "door")).x).toBeCloseTo(140);
    expect(cornerNear(all, get(all, "top"), at(150, 100), 5)).toBeNull();
    // Cutting off a corner of the room leaves it closed.
    const cutOff = removeCorner(room(), get(room(), "top"), cornerNear(room(), get(room(), "top"), at(300, 100), 5)!);
    expect(ends(cutOff, "top")).toEqual([[100, 100], [300, 260]]);
    // Where a third wall meets there is nothing to take out.
    expect(cornerNear([...all, wall("third", at(200, 100), at(200, 200))], get(all, "top"), at(200, 100), 5)).toBeNull();
  });
});

describe("the scale slider", () => {
  it("stops at round lengths, the starting scales among them", () => {
    for (const unit of ["ft", "m"] as const) {
      const { min, max, step } = scaleSlider(unit, "in");
      const start = PLAN_SCALES[unit].pt;
      expect(start).toBeGreaterThan(min);
      expect(start).toBeLessThan(max);
      expect((start - min) % step).toBe(0);
    }
    expect(scaleSlider("ft", "pt")).toEqual({ min: 5, max: 72, step: 1 });
    const metric = scaleSlider("m", "mm");
    expect([metric.min / metric.step, metric.max / metric.step].map(Math.round)).toEqual([4, 63]);
  });
});

describe("rooms and sizes", () => {
  it("a room put down with a click measures 12 by 12 feet inside", () => {
    const marks = roomWalls("square", 1, ...usualRoom("square", at(400, 300), FT), [], FT);
    expect([...wallSizes(marks).values()].map((size) => formatSize(size.length, FT))).toEqual(["12'", "12'", "12'", "12'"]);
    const metric = roomWalls("square", 1, ...usualRoom("square", at(400, 300), M), [], M);
    expect(formatSize([...wallSizes(metric).values()][0]!.length, M)).toBe("4.00 m");
  });

  it("measures an L along its inside, in either drawing direction", () => {
    for (const [a, b] of [[at(100, 100), at(300, 300)], [at(300, 300), at(100, 100)], [at(300, 100), at(100, 300)]] as const) {
      const marks = roomWalls("l", 1, a, b, []);
      const lengths = marks.map((one) => Math.round(wallSizes(marks).get(one.id)!.length));
      // Walls are 8 thick. The two at the inner corner are as long inside as along their middle.
      expect(lengths).toEqual([192, 102, 90, 90, 102, 192]);
    }
  });

  it("a room beside another shares the wall between them", () => {
    const first = room();
    const second = roomWalls("square", 1, at(300, 100), at(400, 260), first);
    expect(second).toHaveLength(3);
    const all = [...first, ...second];
    expect(wallSizes(all).get("right")!.length).toBeCloseTo(152);
    expect(ends(push(all, "right", -50, 0), "top")).toEqual([[100, 100], [250, 100]]);
  });

  it("typing a length moves the wall across the far end, so the room stays square", () => {
    const next = resizeWall(room(), "top", 252);
    expect(wallSizes(next).get("top")!.length).toBeCloseTo(252);
    expect(ends(next, "right")).toEqual([[360, 100], [360, 260]]);
    expect(ends(next, "bottom")).toEqual([[360, 260], [100, 260]]);
    expect(ends(next, "left")).toEqual([[100, 260], [100, 100]]);
  });

  it("types a length on every wall of every shape", () => {
    for (const shape of ["square", "l", "u", "t"] as const) {
      const marks = roomWalls(shape, 1, at(100, 100), at(420, 400), []);
      for (const one of marks) {
        const wanted = wallSizes(marks).get(one.id)!.length + 9;
        expect(wallSizes(resizeWall(marks, one.id, wanted)).get(one.id)!.length).toBeCloseTo(wanted);
      }
    }
  });

  it("a wall by itself grows at its right end", () => {
    expect(ends(resizeWall([wall("a", at(200, 50), at(100, 50))], "a", 150), "a")).toEqual([[250, 50], [100, 50]]);
  });

  it("writes and reads lengths", () => {
    expect(formatSize(189, FT)).toBe(`10' 6"`);
    expect(formatSize(12, FT)).toBe(`8"`);
    expect(formatSize(215.9, FT)).toBe("12'");
    for (const text of [`10' 6"`, "10'6", "10 6", "10.5", "10,5", `126"`, "10ft 6in", "10’ 6”", "3.2004 m", "320.04cm"]) expect(parseSize(text, FT), text).toBeCloseTo(189);
    expect(parseSize(`6 1/2"`, FT)).toBeCloseTo(9.75);
    expect(parseSize("3.2", M)).toBeCloseTo(115.2);
    expect(parseSize("10'", M)).toBeCloseTo(109.73);
    for (const text of ["", "0", "wide", "-4", "3 2 1", "1/0"]) expect(parseSize(text, FT), text).toBeNull();
    expect(parseSize("3 2", M)).toBeNull();
  });
});

describe("how large a room is", () => {
  it("inside its walls, with its doors, whatever its shape", () => {
    for (const [scale, square, l] of [[FT, "12 × 12 ft", "16 × 12 ft"], [M, "4.00 × 4.00 m", "5.00 × 4.00 m"]] as const) {
      const walls = (shape: "square" | "l") => roomWalls(shape, 1, ...usualRoom(shape, at(300, 300), scale), [], scale);
      const square1 = walls("square");
      expect(formatRoom(roomSize([...square1, put("door", "d", square1, at(300, 200))])!, scale)).toBe(square);
      expect(formatRoom(roomSize(walls("l"))!, scale)).toBe(l);
    }
    expect(formatRoom([FT.pt * 10.5, FT.pt * 9], FT)).toBe("10' 6\" × 9'");
  });

  it("is not told for walls that are open, or with other items", () => {
    expect(roomSize(room().slice(1))).toBeNull();
    expect(roomSize([...room(), newPlanItem("actor", 1, at(200, 200), [])])).toBeNull();
  });
});
