import { describe, expect, it } from "vitest";
import { pickedAfter } from "./picking";

const order = ["a", "b", "c", "d", "e"];
const ctrl = { shift: false, toggle: true };
const shift = { shift: true, toggle: false };

describe("picking rows of a list", () => {
  it("adds and takes away one with Ctrl", () => {
    expect(pickedAfter(order, ["a"], ["c"], ctrl, "a")).toEqual(["a", "c"]);
    expect(pickedAfter(order, ["a", "c"], ["a"], ctrl, "c")).toEqual(["c"]);
  });
  it("takes a run with Shift, either way, from the one picked before", () => {
    expect(pickedAfter(order, ["b"], ["d"], shift, "b")).toEqual(["b", "c", "d"]);
    expect(pickedAfter(order, ["b", "c", "d"], ["a"], shift, "b")).toEqual(["a", "b"]);
  });
  it("picks just the one when there is nowhere to start a run", () => {
    expect(pickedAfter(order, [], ["e"], shift, null)).toEqual(["e"]);
  });
  it("adds a run to the rest with both", () => {
    expect(pickedAfter(order, ["a", "c"], ["d"], { shift: true, toggle: true }, "c")).toEqual(["a", "c", "d"]);
  });
  it("takes all of a row that stands for several, or puts all of it back", () => {
    expect(pickedAfter(order, ["a", "b"], ["b", "c"], ctrl, "a")).toEqual(["a", "b", "c"]);
    expect(pickedAfter(order, ["a", "b", "c"], ["b", "c"], ctrl, "a")).toEqual(["a"]);
    expect(pickedAfter(order, ["a"], ["c", "d"], shift, "a")).toEqual(["a", "b", "c", "d"]);
  });
});
