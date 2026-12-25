import type { PointerEvent as ReactPointerEvent } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as commands from "../../../commands";
import { newPlanItem, type PlanKind } from "../../../lib/planItems";
import { createScene } from "../../../model/defaults";
import { addMarks, addScene, updateMark } from "../../../model/edits";
import type { ImageMark, ShapeMark } from "../../../model/types";
import { applyDrawing, drawing } from "../../../stores/drawing";
import { freshProject, replaceProject, useProjectStore } from "../../../stores/projectStore";
import { useSessionStore } from "../../../stores/sessionStore";
import { markupOf, runHook } from "../../../test/renderHook";
import { useAlignGuides } from "../useAlignGuides";
import { useShapeGestures } from "./useShapeGestures";

type Held = { shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean };
type At = [number, number];

const session = () => useSessionStore.getState();
const PAGE = { widthPt: 612, heightPt: 792, rotation: 0 };
const onScript = () => session().tab === "script";
const page = () => drawing().script!.pages[0]!;

/** The gestures of page 1, at one pixel to the point. */
function gestures() {
  const ids = session().selection?.kind === "mark" ? session().selection!.ids : [];
  return runHook(() =>
    useShapeGestures({
      project: drawing(),
      onScript: onScript(),
      pageNum: 1,
      width: page().widthPt,
      selectedId: ids.length === 1 ? ids[0] : undefined,
      selectedIds: ids,
      snapDegrees: null,
      guides: useAlignGuides(1, 1),
    })
  );
}
const at = ([x, y]: At) => ({ x: x / page().widthPt, y: y / page().heightPt });
const event = (held: Held = {}) =>
  ({ shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerId: 1, pointerType: "mouse", currentTarget: { setPointerCapture: () => {} }, ...held }) as unknown as ReactPointerEvent;

type Start = "startDraw" | "startPlan" | "startFreehand" | "grabHandle" | "grabShape";
/** Presses at the first point, goes through the others and lets go at the last. */
function drag(start: Start, points: At[], held?: Held): void {
  const on = gestures();
  on[start](at(points[0]!), event(held));
  for (const point of points.slice(1)) on.move(at(point), event(held));
  on.up(at(points[points.length - 1]!), event(held));
}

const marks = () => drawing().marks as ShapeMark[];
const last = () => marks()[marks().length - 1]!;
const box = ({ x, y, widthPt, heightPt }: ShapeMark | ImageMark & { heightPt?: number }) => [x, y, widthPt, heightPt].map((v) => v === undefined ? v : Math.round(v));
const put = (shape: Partial<ShapeMark>): string => {
  const mark = { id: "one", kind: "shape", page: 1, shape: "rectangle", x: 100, y: 100, widthPt: 80, heightPt: 40, rotation: 0, ...shape } as ShapeMark;
  applyDrawing(addMarks([mark]));
  return mark.id;
};

// No canvas to measure text with: every letter counts as equally wide.
vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });

beforeEach(() => {
  replaceProject({ ...freshProject(), script: { fileName: "a.pdf", pageCount: 1, pages: [PAGE], fingerprint: "" } });
  session().setTab("script");
  session().setActiveTool("select");
  session().clearSelection();
});

describe("shapes on the script", () => {
  it("draws the box dragged out, and selects it", () => {
    session().setShapeKind("ellipse");
    drag("startDraw", [[300, 200], [250, 180], [200, 150]]);
    expect(last().shape).toBe("ellipse");
    expect(box(last())).toEqual([200, 150, 100, 50]);
    expect(session().selection).toEqual({ kind: "mark", ids: [last().id] });
  });

  it("draws an even box with Shift, and one of the usual size on a click", () => {
    session().setShapeKind("rectangle");
    drag("startDraw", [[100, 100], [160, 130]], { shiftKey: true });
    expect(box(last())).toEqual([100, 100, 60, 60]);
    drag("startDraw", [[300, 300], [301, 300]]);
    expect(box(last())).toEqual([252, 270, 96, 60]);
  });

  it("moves a shape by its middle, as one step to undo", () => {
    put({ fill: { opacityPct: 50 } });
    drag("grabShape", [[140, 120], [150, 130], [173, 158]]);
    expect(box(last())).toEqual([133, 138, 80, 40]);
    commands.undo();
    expect(box(last())).toEqual([100, 100, 80, 40]);
  });

  it("only selects a shape that is locked in place", () => {
    put({ fill: { opacityPct: 50 }, locked: true });
    drag("grabShape", [[140, 120], [200, 200]]);
    expect(box(last())).toEqual([100, 100, 80, 40]);
    expect(session().selection).toEqual({ kind: "mark", ids: ["one"] });
  });

  it("resizes from a corner and turns from the handle above", () => {
    session().selectMarks([put({})]);
    drag("grabHandle", [[180, 140], [200, 170]]);
    expect(box(last())).toEqual([100, 100, 100, 70]);
    drag("grabHandle", [[150, 78], [260, 135]]);
    expect(last().rotation).toBeCloseTo(90);
  });

  it("puts a gesture that was cut short out of mind", () => {
    const on = gestures();
    on.startDraw(at([10, 10]), event());
    on.move(at([90, 90]), event());
    on.cancel();
    expect(on.up(at([90, 90]), event())).toBe(false);
    expect(marks()).toHaveLength(0);
  });

  it("finds what is on top at a point, and what a box touches", () => {
    put({ id: "low", fill: { opacityPct: 50 } });
    put({ id: "high", x: 120, fill: { opacityPct: 50 } });
    put({ id: "bright", shape: "highlight", x: 100, y: 300 });
    const on = gestures();
    expect(on.shapeAt(at([150, 120]))).toMatchObject({ id: "high" });
    expect(on.shapeAt(at([105, 120]))).toMatchObject({ id: "low" });
    expect(on.shapeAt(at([140, 320]))).toMatchObject({ id: "bright" });
    expect(on.shapeAt(at([400, 400]))).toBeNull();
    expect(on.shapesInBox({ x: 185, y: 90 }, { x: 260, y: 160 })).toEqual(["high"]);
    expect(on.erasableAt(at([150, 120]))).toEqual(["low", "high"]);
  });

  it("keeps the proportions of an image", () => {
    const image = { id: "image", kind: "image", page: 1, assetId: "a", x: 100, y: 100, widthPt: 100 } as ImageMark;
    applyDrawing((p) => ({ ...p, assets: [{ id: "a", name: "a.png", widthPx: 200, heightPx: 100 } as (typeof p.assets)[number]], marks: [image] }));
    session().selectMarks(["image"]);
    drag("grabHandle", [[200, 150], [300, 200]]);
    expect(drawing().marks[0]).toMatchObject({ x: 100, y: 100, widthPt: 200 });
    drag("grabShape", [[150, 130], [170, 135]]);
    expect(drawing().marks[0]).toMatchObject({ x: 120, y: 105, widthPt: 200 });
  });
});

describe("paths", () => {
  const press = (on: ReturnType<typeof gestures>, point: At, held?: Held) => (on.pathDown(at(point), event(held)), on.up(at(point), event(held)));

  it("draws a freehand stroke, but not for a stray click", () => {
    session().setActiveTool("pen");
    drag("startFreehand", [[100, 100], [101, 100]]);
    expect(marks()).toHaveLength(0);
    drag("startFreehand", [[100, 100], [130, 120], [160, 100], [190, 120]]);
    expect(last().shape).toBe("path");
    expect(last().path!.points.length).toBeGreaterThan(1);
  });

  it("draws a path point by point, and closes it on its first point", () => {
    session().setActiveTool("polygon");
    const on = gestures();
    for (const point of [[100, 100], [200, 100], [200, 180], [102, 101]] as At[]) press(on, point);
    expect(on.drawingPath()).toBe(false);
    expect(last().path).toMatchObject({ closed: true });
    expect(last().path!.points).toHaveLength(3);
    expect(box(last())).toEqual([100, 100, 100, 80]);
  });

  it("leaves a path open when it is finished early", () => {
    session().setActiveTool("polygon");
    const on = gestures();
    press(on, [100, 100]);
    press(on, [200, 150]);
    on.finishPath(false);
    expect(last().path).toMatchObject({ closed: false });
  });

  const triangle = (): string => {
    session().setActiveTool("polygon");
    const on = gestures();
    for (const point of [[100, 100], [200, 100], [200, 180], [100, 100]] as At[]) press(on, point);
    session().setActiveTool("select");
    session().selectMarks([last().id]);
    return last().id;
  };

  it("moves one point, and pulls curve handles out of it with Alt", () => {
    triangle();
    drag("grabHandle", [[200, 180], [200, 240]]);
    expect(box(last())).toEqual([100, 100, 100, 140]);
    drag("grabHandle", [[200, 100], [230, 100]], { altKey: true });
    expect(last().path!.points[1]).toHaveProperty("out");
  });

  it("adds a point where the path is double-clicked, and offers to take it out", () => {
    const id = triangle();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 5000);
    expect(gestures().doubleClick(at([150, 100]))).toBe(true);
    vi.restoreAllMocks();
    expect(last().path!.points).toHaveLength(4);
    const menu = gestures().pathMenu(id, at([150, 100]));
    const remove = menu.find((entry) => entry !== "separator" && entry.label === "Delete point") as { onSelect: () => void };
    remove.onSelect();
    expect(last().path!.points).toHaveLength(3);
  });
});

describe("floor plans", () => {
  beforeEach(() => {
    useProjectStore.getState().apply(addScene(createScene()));
    session().setTab("setups");
    commands.newSetupHere();
  });
  const place = (kind: PlanKind, x: number, y: number): string => {
    const shape = newPlanItem(kind, 1, { x, y }, drawing().marks);
    applyDrawing(addMarks([shape]));
    return shape.id;
  };
  const middle = (shape: ShapeMark): At => [Math.round(shape.x + shape.widthPt / 2), Math.round(shape.y + shape.heightPt / 2)];

  it("puts a camera where it is pressed, looking where it is dragged", () => {
    session().setPlanKind("camera");
    drag("startPlan", [[300, 300], [400, 300]]);
    const right = last();
    session().setPlanKind("camera");
    drag("startPlan", [[300, 200], [300, 100]]);
    expect([right.shape, last().shape]).toEqual(["camera", "camera"]);
    expect(right.rotation - last().rotation).toBeCloseTo(90);
    expect(session().activeTool).toBe("select");
  });

  it("puts down several with Shift", () => {
    session().setPlanKind("light");
    drag("startPlan", [[300, 300]], { shiftKey: true });
    expect(session().activeTool).toBe("plan");
    expect(marks().map((mark) => mark.shape)).toEqual(["light"]);
  });

  it("draws a square room as four walls that meet", () => {
    session().setPlanKind("room");
    drag("startPlan", [[100, 100], [200, 200], [300, 250]]);
    expect(marks().map((mark) => mark.shape)).toEqual(["wall", "wall", "wall", "wall"]);
    expect(session().selection!.ids).toHaveLength(4);
  });

  it("draws walls corner after corner, and ends on the first corner", () => {
    session().setPlanKind("wall");
    const on = gestures();
    for (const point of [[100, 100], [300, 100], [300, 250], [101, 101]] as At[]) {
      on.startPlan(at(point), event());
      on.up(at(point), event());
    }
    expect(marks()).toHaveLength(3);
    // The next press starts afresh: a click alone is only a first corner.
    on.startPlan(at([400, 400]), event());
    on.up(at([400, 400]), event());
    expect(marks()).toHaveLength(3);
  });

  it("moves the walls that meet at a corner together, or one alone with Alt", () => {
    /** How many walls of a room change when its first corner is dragged. */
    const moved = (held?: Held): number => {
      replaceProject({ ...useProjectStore.getState().project });
      session().setPlanKind("room");
      drag("startPlan", [[100, 100], [300, 250]]);
      const before = marks();
      session().selectMarks([before[0]!.id]);
      drag("grabHandle", [[100, 100], [80, 70]], { ctrlKey: true, ...held });
      const changed = marks().filter((mark, i) => mark !== before[i]).length;
      session().selectMarks(marks().map((mark) => mark.id));
      commands.deleteSelection();
      return changed;
    };
    expect(moved()).toBe(2);
    expect(moved({ altKey: true })).toBe(1);
  });

  it("gives an actor a next position with the Movement tool, and ties an arrow between two items", () => {
    const actor = place("actor", 200, 200);
    session().setPlanKind("move");
    drag("startPlan", [[200, 200], [300, 260]]);
    expect(marks()[0]!.plan!.stops).toHaveLength(1);
    expect(session().pathPoint).toEqual({ markId: actor, index: 0 });
    applyDrawing(updateMark(actor, (mark) => ({ ...mark, plan: { ...(mark as ShapeMark).plan, stops: undefined } }) as ShapeMark));
    const camera = place("camera", 400, 400);
    session().setPlanKind("move");
    drag("startPlan", [[200, 200], [400, 400]]);
    expect(last().shape).toBe("move");
    expect(last().plan!.ties).toEqual({ from: actor, to: camera });
  });

  it("moves an item, and one of its positions by itself", () => {
    place("actor", 200, 200);
    session().setPlanKind("move");
    drag("startPlan", [[200, 200], [300, 260]]);
    drag("grabShape", [[300, 260], [320, 300]], { ctrlKey: true });
    expect(middle(last())).toEqual([200, 200]);
    expect(last().plan!.stops![0]).toMatchObject({ x: 320, y: 300 });
  });

  it("draws the handles of what is selected, and marks each of several", () => {
    const id = place("camera", 200, 200);
    expect(markupOf(gestures().handlesLayer)).toBe("<svg></svg>");
    session().selectMarks([id]);
    expect(markupOf(gestures().handlesLayer)).toContain("shape-handles");
    session().selectMarks([id, place("light", 300, 300)]);
    expect(markupOf(gestures().handlesLayer).match(/<polygon/g)).toHaveLength(2);
  });
});
