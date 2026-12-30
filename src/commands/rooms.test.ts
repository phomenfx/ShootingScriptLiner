import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newPlanItem, type PlanKind } from "../lib/planItems";
import { roomOf } from "../model/rooms";
import { addScene, addShot, updateShot } from "../model/edits";
import { createScene, createShot } from "../model/defaults";
import { setupsInScript } from "../model/setups";
import type { ShapeMark } from "../model/types";
import { applyDrawing, drawing } from "../stores/drawing";
import { breakUndoGroup, freshProject, replaceProject, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import * as commands from ".";

const session = () => useSessionStore.getState();
const setups = () => setupsInScript(useProjectStore.getState().project).map((found) => found.setup);
const kinds = () => drawing().marks.map((mark) => (mark as ShapeMark).shape);
const item = (kind: PlanKind) => drawing().marks.find((mark) => (mark as ShapeMark).shape === kind) as ShapeMark;
function put(kind: PlanKind, x: number, y: number): void {
  const shape = newPlanItem(kind, 1, { x, y }, drawing().marks);
  applyDrawing((p) => ({ ...p, marks: [...p.marks, shape] }));
  breakUndoGroup();
}
/** Moves an item, then waits for what is said about it. */
function move(kind: PlanKind, dx: number) {
  breakUndoGroup();
  commands.editPlanItem(item(kind).id, (shape) => ({ ...shape, x: shape.x + dx }));
  vi.advanceTimersByTime(600);
  return session().notices.at(-1);
}
const open = (index: number) => session().select("setup", setups()[index]!.id);

beforeEach(() => {
  vi.useFakeTimers();
  replaceProject(freshProject());
  useProjectStore.getState().apply(addScene(createScene()));
  session().setTab("setups");
  commands.newSetupHere();
  put("furniture", 300, 200);
  put("actor", 200, 300);
  put("actor", 500, 300);
  put("camera", 350, 500);
  commands.newSetupFrom("same");
  vi.advanceTimersByTime(20000);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("adding from the right-click menu", () => {
  beforeEach(() => open(0));

  it("puts an item where the pointer was, facing the nearest actor, as one undo step", () => {
    const before = drawing().marks.length;
    commands.addPlanItem("light", { x: 200, y: 100 }, { light: "LED panel" });
    const light = item("light");
    expect(light).toMatchObject({ rotation: 180, plan: { light: "LED panel" } });
    expect([light.x + light.widthPt / 2, light.y + light.heightPt / 2]).toEqual([200, 100]);
    expect(session().selection).toMatchObject({ kind: "mark", ids: [light.id] });
    useProjectStore.temporal.getState().undo();
    expect(drawing().marks).toHaveLength(before);
  });

  it("puts a door on the wall it is on, and a room around the pointer", () => {
    commands.addRoomAt("square", { x: 300, y: 400 });
    expect(kinds().filter((kind) => kind === "wall")).toHaveLength(4);
    expect(session().selection!.ids).toHaveLength(4);
    const wall = item("wall");
    commands.addPlanItem("door", { x: 300, y: wall.y + 10 });
    expect(item("door").y + item("door").heightPt / 2).toBeCloseTo(wall.y + wall.heightPt / 2);
    commands.addPlanItem("actor", { x: 300, y: 400 }, { label: "Anna" });
    expect(item("actor")).toBeDefined();
    expect(drawing().marks.at(-1)).toMatchObject({ plan: { label: "Anna" } });
  });
});

describe("changing something shared", () => {
  it("shares the set and copies the actors, but not the camera", () => {
    expect(kinds().sort()).toEqual(["actor", "actor", "furniture"]);
    expect(roomOf(useProjectStore.getState().project, setups()[1]!)!.sheet.marks).toHaveLength(1);
  });

  it("says how many setups changed, and Only here keeps it to this one as the same undo step", () => {
    const x = item("furniture").x;
    const notice = move("furniture", 40);
    expect(notice).toMatchObject({ text: "Furniture moved in 2 setups.", action: { label: "Only here" } });
    (notice as { action: { run: () => void } }).action.run();
    expect(item("furniture").x).toBe(x + 40);
    expect(session().notices).toHaveLength(0);
    open(0);
    expect(item("furniture").x).toBe(x);
    commands.undo();
    open(1);
    expect(item("furniture").x).toBe(x);
  });

  it("says nothing about a setup's own things, or after an undo", () => {
    expect(move("actor", 10)).toBeUndefined();
    move("furniture", 10);
    commands.undo();
    vi.advanceTimersByTime(600);
    expect(session().notices).toHaveLength(0);
  });
});

describe("the 180° line", () => {
  it("runs through the first two actors with the camera on its good side, and is only added once", () => {
    open(0);
    commands.addAxis();
    const line = item("axis");
    expect(line.plan!.between).toEqual(["A", "B"]);
    expect(line.widthPt).toBeGreaterThan(600);
    commands.addAxis();
    expect(kinds().filter((kind) => kind === "axis")).toHaveLength(1);
  });
});

describe("copies", () => {
  it("get the next free letter, and don't go on the script", () => {
    open(0);
    session().select("mark", item("camera").id);
    commands.duplicateSelection();
    const labels = () => drawing().marks.flatMap((mark) => (mark.kind === "shape" && mark.shape === "camera" ? [mark.plan!.label] : []));
    expect(labels()).toEqual(["A", "B"]);
    commands.copy();
    session().setTab("script");
    commands.paste();
    expect(useProjectStore.getState().project.marks).toHaveLength(0);
    expect(session().notices).toHaveLength(1);
    session().setTab("setups");
  });
});

describe("a blank plan", () => {
  /** A scene with one setup, whose plan has something on it at a scale. */
  function sceneWith(unit: "ft" | "m") {
    const scene = createScene();
    useProjectStore.getState().apply(addScene(scene));
    session().select("scene", scene.id);
    commands.newSetupHere();
    commands.setPlanScale({ unit, pt: 20 });
    put("wall", 200, 200);
  }
  const scale = () => commands.planSetup()!.plan?.scale;

  it("takes the scale of its own scene before that of the rest of the project", () => {
    sceneWith("ft");
    const feet = useProjectStore.getState().project.scenes.at(-1)!.id;
    sceneWith("m");
    session().select("scene", feet);
    commands.newSetupHere();
    expect(scale()).toBeUndefined();
    commands.pickPlanTool("camera");
    expect(scale()).toEqual({ unit: "ft", pt: 20 });
  });
});

describe("the cast on the plan", () => {
  it("offers who is in the setup's shots first, without who is there already", () => {
    open(0);
    commands.newShotFromCamera(item("camera").id);
    const { scenes } = useProjectStore.getState().project;
    const [mine, other] = [scenes[0]!.shots.at(-1)!.id, createShot(useProjectStore.getState().project)];
    useProjectStore.getState().apply(addShot(scenes[0]!.id, { ...other, cast: ["Vera", "Milo"] }));
    useProjectStore.getState().apply(updateShot(mine, (shot) => ({ ...shot, cast: ["Milo", "Ada"] })));
    commands.nameItem(item("actor").id, " ada ");
    expect(item("actor").plan!.label).toBe("ada");
    expect(commands.castForPlan(useProjectStore.getState().project)).toEqual(["Milo", "Vera"]);
    // The tool puts down who is in this setup's shots, and nobody else on its own.
    expect(commands.nextInShots()).toBe("Milo");
    commands.nameItem(item("actor").id, "Milo");
    expect(commands.nextInShots()).toBe("Ada");
    useProjectStore.getState().apply(updateShot(mine, (shot) => ({ ...shot, cast: ["Milo"] })));
    expect(commands.nextInShots()).toBeUndefined();
  });

  it("a tool can stay on, and is put down with the Select tool", () => {
    commands.pickPlanTool("actor", { several: true, actor: "Milo" });
    expect(session()).toMatchObject({ activeTool: "plan", planKind: "actor", placeSeveral: true, nextActor: "Milo" });
    session().setActiveTool("select");
    expect(session()).toMatchObject({ placeSeveral: false, nextActor: null });
  });
});

describe("a shot from a camera", () => {
  it("is added to the camera's setup", () => {
    open(0);
    commands.newShotFromCamera(item("camera").id);
    const p = useProjectStore.getState().project;
    expect(p.scenes[0]!.shots.at(-1)!.setupId).toBe(setups()[0]!.id);
  });
});
