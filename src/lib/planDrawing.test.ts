import { describe, expect, it } from "vitest";
import { withLook } from "../model/edits";
import type { PlanStyle as Look, ShapeMark } from "../model/types";
import { readSettings } from "../io/readSettings";
import { defaultSettings } from "../model/defaults";
import { inUsualStyle, markAsDefaults } from "../model/markDefaults";
import { planCaption, planFill, planParts, type PlanPart } from "./planDrawing";
import { newPlanItem, PLAN_KINDS, withEnds, withPosition, type PlanKind } from "./planItems";
import { wallEdges } from "./planWalls";

const COLOR = "#123456";
const item = (kind: PlanKind, look: Look = {}): ShapeMark => withLook({ ...newPlanItem(kind, 1, { x: 100, y: 100 }, []), id: kind, plan: { ...newPlanItem(kind, 1, { x: 100, y: 100 }, []).plan, ...(kind === "furniture" ? { label: "Table" } : {}) } }, look);
type Figure = Extract<PlanPart, { points: object }>;
const figures = (parts: PlanPart[]) => parts.filter((part): part is Figure => "points" in part);
const words = (parts: PlanPart[]) => parts.flatMap((part) => ("text" in part ? [part] : []));

describe("the look of floor plan items", () => {
  it("stays the usual one until something is picked, and comes back", () => {
    for (const kind of PLAN_KINDS) {
      const plain = item(kind);
      const styled = withLook(plain, { stroke: { pattern: "straight", widthPt: 5 }, fill: { color: "#00FF00", opacityPct: 40 }, outline: { color: "#FFFFFF", widthPt: 2 }, textColor: "#FFFFFF", textStyle: { sizePt: 20 }, coneOpacityPct: 50 });
      expect(planParts(styled, COLOR)).not.toEqual(planParts(plain, COLOR));
      expect(withLook(styled, { stroke: undefined, fill: undefined, outline: undefined, textColor: undefined, textStyle: undefined, coneOpacityPct: undefined })).toEqual(plain);
    }
    expect(planFill(item("furniture"), "#777777")).toEqual({ color: "#EFEFEF", opacityPct: 100 });
    expect(planFill(item("camera"), COLOR)).toEqual({ color: COLOR, opacityPct: 100 });
    expect(planFill(item("actor"), COLOR)).toEqual({ color: "#FFFFFF", opacityPct: 100 });
  });

  it("thickens every line by the same share", () => {
    const widths = (look: Look) => figures(planParts(item("door", look), COLOR)).flatMap((part) => part.widthPt ?? []);
    expect(widths({})).toEqual([1, 2.5]);
    expect(widths({ stroke: { pattern: "straight", widthPt: 5 } })).toEqual([2, 5]);
  });

  it("gives a camera with a fill of its own an edge, and a letter that can be read on it", () => {
    const camera = (color: string, opacityPct = 100) => planParts(item("camera", { fill: { color, opacityPct } }), COLOR);
    expect(figures(planParts(item("camera"), COLOR)).at(-1)!.stroke).toBeUndefined();
    expect(figures(camera("#FFFFFF")).at(-1)).toMatchObject({ fill: "#FFFFFF", stroke: COLOR });
    expect(words(camera("#FFFFFF"))[0]!.color).toBe("#222222");
    expect(words(camera("#000000"))[0]!.color).toBe("#FFFFFF");
    // Nothing behind it to tell, so it takes the camera's color.
    expect(figures(camera("#FFFFFF", 0)).at(-1)!.fill).toBeUndefined();
    expect(words(camera("#FFFFFF", 0))[0]!.color).toBe(COLOR);
  });

  it("puts an outline under the item, not around its cone or its words", () => {
    const halo = { color: "#FFFFFF", widthPt: 2 };
    const parts = planParts(item("camera", { outline: halo }), COLOR, { caption: "1A" });
    expect(figures(parts).map((part) => [!!part.area, part.stroke, part.widthPt])).toEqual([[true, undefined, undefined], [false, "#FFFFFF", 4], [false, undefined, undefined]]);
    expect(words(parts).map((part) => part.halo)).toEqual([undefined, undefined]);
  });

  it("writes a caption in a style of its own, where it was moved to", () => {
    const halo = { color: "#FFFFFF", widthPt: 2 };
    const caption = (plan: object) => planCaption({ ...item("camera"), plan: { ...item("camera").plan, ...plan } }, COLOR, { caption: "1A" });
    const usual = caption({})!;
    expect(usual).toMatchObject({ text: "1A", sizePt: 11, bold: true, color: COLOR });
    expect(caption({ textColor: "#FF0000", textStyle: { font: "Georgia", sizePt: 21, bold: false, italic: true, outline: halo } })).toMatchObject({ text: "1A", font: "Georgia", sizePt: 21, bold: false, italic: true, color: "#FF0000", halo, at: { x: usual.at.x, y: usual.at.y + 5 } });
    expect(caption({ caption: { text: "Crane", offset: { x: 30, y: -10 } } })).toMatchObject({ text: "Crane", at: { x: usual.at.x + 30, y: usual.at.y - 10 } });
    expect(caption({ caption: { hide: true } })).toBeNull();
  });

  it("starts new items in the style picked for their kind", () => {
    const styled = withLook({ ...item("light"), color: "#0000FF" }, { fill: { opacityPct: 50 }, textStyle: { sizePt: 18 } });
    const moved = { ...styled, plan: { ...styled.plan, noFill: true, label: "Key", caption: { offset: { x: 5, y: 5 } } } };
    const settings = readSettings(JSON.parse(JSON.stringify(markAsDefaults(defaultSettings(), moved))));
    expect(inUsualStyle(settings, item("light"))).toMatchObject({ color: "#0000FF", fill: { opacityPct: 50 }, plan: { noFill: true, textStyle: { sizePt: 18 } } });
    expect(inUsualStyle(settings, item("light")).plan).not.toHaveProperty("caption");
    expect(inUsualStyle(settings, item("camera"))).toEqual(item("camera"));
  });

  it("halves a cone's own opacity where a camera goes next, and not a see-through body", () => {
    const parts = figures(planParts(withPosition(item("camera", { coneOpacityPct: 40, fill: { opacityPct: 60 } }), 0, { x: 300, y: 100 }), COLOR));
    expect(parts.filter((part) => part.area).map((part) => part.opacity)).toEqual([0.2, 0.4]);
    expect(parts.filter((part) => !part.area && part.fill && part.opacity).map((part) => part.opacity)).toEqual([0.6, 0.6]);
  });
});

describe("walls with a look of their own", () => {
  const wall = (id: string, a: [number, number], b: [number, number], look: Look = { fill: { opacityPct: 0 } }) =>
    withEnds({ ...item("wall", look), id, heightPt: 10 }, { x: a[0], y: a[1] }, { x: b[0], y: b[1] });
  const round = (points: { x: number; y: number }[]) => points.map((p) => [Math.round(p.x), Math.round(p.y)]);

  it("meet in clean corners", () => {
    const edges = wallEdges([wall("top", [0, 0], [100, 0]), wall("side", [100, 0], [100, 80])]);
    const top = edges.get("top")!;
    expect(top.open).toEqual([false, true]);
    expect(top.sides.map(round).sort((p, q) => p[0]![1]! - q[0]![1]!)).toEqual([[[-5, -5], [105, -5]], [[-5, 5], [95, 5]]]);
    const side = edges.get("side")!;
    expect(side.open).toEqual([true, false]);
    expect(side.sides.map(round).sort((p, q) => p[0]![0]! - q[0]![0]!)).toEqual([[[95, 5], [95, 85]], [[105, -5], [105, 85]]]);
  });

  it("stop at the face of a wall they end on, and go straight on from one in line", () => {
    const edges = wallEdges([wall("top", [0, 0], [100, 0]), wall("mid", [50, 0], [50, 60]), wall("on", [100, 0], [200, 0])]);
    expect(edges.get("mid")!.sides.map((side) => round(side)[0]![1])).toEqual([5, 5]);
    expect(edges.get("on")!.sides.map((side) => round(side)[0]![0])).toEqual([100, 100]);
  });

  it("are only worked out where they show", () => {
    expect(wallEdges([wall("plain", [0, 0], [100, 0], {})]).size).toBe(0);
    const open = wall("a", [0, 0], [100, 0]);
    // Two sides and the free ends.
    expect(figures(planParts(open, COLOR, { edges: wallEdges([open]).get("a") })).filter((part) => part.stroke)).toHaveLength(4);
  });
});

describe("people and stands", () => {
  const texts = (shape: ShapeMark) => planParts(shape, "#222222").flatMap((part) => ("text" in part ? [part] : []));
  it("an actor shows which way they face, with their letter upright", () => {
    const actor = { ...newPlanItem("actor", 1, { x: 100, y: 100 }, []), id: "a" };
    const turned = { ...actor, rotation: 90 };
    expect(planParts(turned, "#222222")).not.toEqual(planParts(actor, "#222222"));
    expect(texts(turned)).toEqual(texts(actor));
  });
  it("a stand has three legs", () => {
    expect(planParts({ ...newPlanItem("stand", 1, { x: 100, y: 100 }, []), id: "s" }, "#222222").filter((part) => "stroke" in part)).toHaveLength(3);
  });
});
