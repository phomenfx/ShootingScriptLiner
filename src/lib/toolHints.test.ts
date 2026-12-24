import { expect, it } from "vitest";
import { toolHint } from "./toolHints";

const at = { tool: "select" as const, drawing: 0, selected: 0, pointPicked: false };

it("the hint follows what is going on", () => {
  expect(toolHint(at)).toContain("select");
  expect(toolHint({ ...at, selected: 1 })).toContain("nudge");
  expect(toolHint({ ...at, selected: 3 })).toContain("all");
  expect(toolHint({ ...at, selected: 1, pointPicked: true })).toContain("point");
  expect(toolHint({ ...at, tool: "polygon", drawing: 2 })).not.toContain("close");
  expect(toolHint({ ...at, tool: "polygon", drawing: 3 })).toContain("close");
});
