import { describe, expect, it } from "vitest";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { planParts } from "../lib/planDrawing";
import { camerasOver, endsOf, newPlanItem, withPosition, withStop, withTies } from "../lib/planItems";
import { shapeCenter } from "../lib/shapeGeometry";
import { createProject, createScene } from "./defaults";
import { addMarks, deleteMarks, shiftMarks, updateMark } from "./edits";
import { backToRoom, changedItems, copyRoom, deleteRoom, emptyRooms, findRoom, hiddenItems, hideItems, joinRoom, leaveRoom, makeOwn, makeRoom, newIds, onlyHere, planInSameRoom, renameRoom, shareItems, showHiddenItems, takeFromRoom, whereIs } from "./rooms";
import { addSetup, createSetup, deleteSetup, findSetup } from "./setups";
import { changedDrawing, findSheet, onSheet, setupSheet, sheetView, updateSheet } from "./sheets";
import type { Project, ShapeMark } from "./types";

const [one, two] = [setupSheet("1"), setupSheet("2")];
const item = (kind: Parameters<typeof newPlanItem>[0], id: string, x = 200, y = 200): ShapeMark => ({ ...newPlanItem(kind, 1, { x, y }, []), id });
const move = (id: string, dx: number) => shiftMarks(new Map([[id, { dx, dy: 0 }]]));
const setup = (project: Project, id: string) => findSetup(project, id)!.setup;
const ids = (project: Project, ref: typeof one) => sheetView(project, ref).marks.map((mark) => mark.id);
const x = (project: Project, ref: typeof one, id: string) => (sheetView(project, ref).marks.find((mark) => mark.id === id) as ShapeMark | undefined)?.x;

/** Two setups in one kitchen: a wall and a table in the room, and a camera and an actor in the first. */
function kitchen(): Project {
  const scene = createScene({ location: "KITCHEN" });
  let p: Project = { ...createProject(), scenes: [scene] };
  p = addSetup(scene.id, { ...createSetup("1-1"), id: "1" })(p);
  p = onSheet(one, addMarks([item("wall", "W"), item("furniture", "T"), item("camera", "C"), item("actor", "A")]))(p);
  p = makeRoom("1", "R")(p);
  p = addSetup(scene.id, { ...createSetup("1-2"), id: "2", roomId: "R" })(p);
  return p;
}

describe("rooms", () => {
  it("two setups share the set, but not cameras and people", () => {
    const p = kitchen();
    expect(findRoom(p, "R")!.name).toBe("Kitchen");
    expect(ids(p, one)).toEqual(["W", "T", "C", "A"]);
    expect(ids(p, two)).toEqual(["W", "T"]);
    const drawn = onSheet(two, addMarks([item("door", "D"), item("light", "L")]))(p);
    expect(ids(drawn, one)).toEqual(["W", "T", "D", "C", "A"]);
    expect(whereIs(drawn, setup(drawn, "2"), "D")).toBe("room");
    expect(whereIs(drawn, setup(drawn, "2"), "L")).toBe("setup");
  });

  it("moving something shared moves it everywhere, and nothing else is touched", () => {
    const p = kitchen();
    const moved = onSheet(two, move("T", 50))(p);
    expect(x(moved, one, "T")).toBe(x(p, one, "T")! + 50);
    expect(changedItems(findRoom(p, "R")!.sheet.marks, findRoom(moved, "R")!.sheet.marks)).toEqual(["T"]);
    expect(setup(moved, "2")).toBe(setup(p, "2"));
    // A setup's own camera leaves the room alone.
    expect(onSheet(one, move("C", 50))(p).rooms).toBe(p.rooms);
  });

  it("one setup cheats the table, and the other doesn't change", () => {
    const p = kitchen();
    const moved = onSheet(two, move("T", 50))(p);
    const cheated = onlyHere("2", findRoom(p, "R")!.sheet.marks, new Map([["T", "T2"]]))(moved);
    expect(sheetView(cheated, one).marks).toEqual(sheetView(p, one).marks);
    expect(ids(cheated, two)).toEqual(["W", "T2"]);
    expect(x(cheated, two, "T2")).toBe(x(p, one, "T")! + 50);
    expect(whereIs(cheated, setup(cheated, "2"), "T2")).toBe("version");
    expect(hiddenItems(cheated, setup(cheated, "2"))).toEqual([]);
    // Moving the shared one again doesn't touch the cheat.
    expect(x(onSheet(one, move("T", -30))(cheated), two, "T2")).toBe(x(cheated, two, "T2"));
    // Back to the room's, by asking or by deleting the version.
    expect(ids(backToRoom("2", ["T2"])(cheated), two)).toEqual(["W", "T"]);
    expect(ids(onSheet(two, deleteMarks(["T2"]))(cheated), two)).toEqual(["W", "T"]);
    // Or this version for everyone.
    const everyone = shareItems("2", ["T2"])(cheated);
    expect(x(everyone, one, "T")).toBe(x(cheated, two, "T2"));
    expect(ids(everyone, two)).toEqual(["W", "T"]);
    expect(setup(everyone, "2").hidden).toBeUndefined();
  });

  it("a new part of a setup's own wall can be kept out of the room", () => {
    const p = onSheet(two, addMarks([item("wall", "W2")]))(kitchen());
    expect(ids(p, one)).toContain("W2");
    const own = takeFromRoom("2", ["W2"])(p);
    expect(ids(own, one)).not.toContain("W2");
    expect(whereIs(own, setup(own, "2"), "W2")).toBe("setup");
    expect(takeFromRoom("2", ["none"])(p)).toBe(p);
  });

  it("removing something shared can be for one setup only", () => {
    const p = kitchen();
    const gone = onSheet(two, deleteMarks(["T"]))(p);
    expect(ids(gone, one)).toEqual(["W", "C", "A"]);
    const here = onlyHere("2", findRoom(p, "R")!.sheet.marks, newIds(["T"]))(gone);
    expect(sheetView(here, one).marks).toEqual(sheetView(p, one).marks);
    expect(ids(here, two)).toEqual(["W"]);
    expect(ids(showHiddenItems("2")(here), two)).toEqual(["W", "T"]);
  });

  it("sharing is per item", () => {
    const p = kitchen();
    const shared = shareItems("1", ["A", "C"])(p);
    expect(ids(shared, two)).toEqual(["W", "T", "A"]); // the camera stays with its setup
    const own = makeOwn("2", new Map([["A", "A2"]]))(shared);
    expect(ids(own, two)).toEqual(["W", "T", "A2"]);
    expect(ids(own, one)).toContain("A");
    const hidden = hideItems("2", ["W", "C"])(p);
    expect(ids(hidden, two)).toEqual(["T"]);
    expect(ids(hidden, one)).toContain("W");
    // A drawing on the page leaves hidden items in the room.
    expect(ids(onSheet(two, move("T", 5))(hidden), one)).toContain("W");
  });

  it("the page belongs to the room", () => {
    const sized = updateSheet(two, (sheet) => ({ ...sheet, widthPt: 1000, scale: { unit: "ft", pt: 18 } }))(kitchen());
    expect(findSheet(sized, one)).toMatchObject({ widthPt: 1000, scale: { unit: "ft", pt: 18 } });
  });

  it("leaving, copying and deleting a room lose nothing", () => {
    const p = onlyHere("2", findRoom(kitchen(), "R")!.sheet.marks, new Map([["T", "T2"]]))(onSheet(two, move("T", 50))(kitchen()));
    const looks = (project: Project, ref: typeof one) => sheetView(project, ref).marks.map((mark) => ({ ...mark, id: "", from: "" }));
    const left = leaveRoom("2")(p);
    expect(looks(left, two)).toEqual(looks(p, two));
    expect(setup(left, "2")).not.toHaveProperty("roomId");
    const copied = copyRoom("2", "R2")(p);
    expect(looks(copied, two)).toEqual(looks(p, two));
    expect(findRoom(copied, "R2")!.name).toBe("Kitchen copy");
    expect(looks(backToRoom("2", ["T2"])(copied), two)).toEqual(looks(kitchen(), two));
    expect(sheetView(onSheet(two, deleteMarks(ids(copied, two)))(copied), one).marks).toEqual(sheetView(p, one).marks);
    const without = deleteRoom("R")(p);
    expect(without.rooms).toBeUndefined();
    expect([looks(without, one), looks(without, two)]).toEqual([looks(p, one), looks(p, two)]);
    // Deleting the setups keeps the room.
    expect(emptyRooms(deleteSetup("1")(deleteSetup("2")(p))).map((room) => room.id)).toEqual(["R"]);
    const joined = joinRoom("2", "R2")(copyRoom("1", "R2")(p));
    expect(ids(joined, two)).toHaveLength(3);
    expect(setup(joined, "2").plan!.marks[0]!.from).toBeUndefined();
    expect(renameRoom("R", "kitchen COPY")(copied)).toBe(copied);
  });

  it("another setup in the same room starts with the people, not the camera", () => {
    const next = planInSameRoom(setup(kitchen(), "1"));
    expect(next.roomId).toBe("R");
    expect(next.plan!.marks.map((mark) => (mark as ShapeMark).shape)).toEqual(["actor"]);
    expect(next.plan!.marks[0]!.id).not.toBe("A");
  });

  it("an undo stays on the setup that is open", () => {
    const p = kitchen();
    const moved = onSheet(two, move("T", 50))(p);
    expect(changedDrawing(p, moved, two)).toEqual({ ref: two });
    expect(changedDrawing(p, moved, null)).toEqual({ ref: one });
  });

  it("draws a cone filled, outlined with open ends, both or neither", () => {
    // Everything but the camera itself: its body and its letter.
    const camera = item("camera", "C");
    const cone = (look: object) => planParts({ ...camera, plan: { ...camera.plan, ...look } }, "#000000").slice(0, -2);
    const [fill] = cone({});
    expect(cone({})).toMatchObject([{ closed: true, fill: "#000000" }]);
    const sides = cone({ sides: true, noFill: true });
    expect(sides).toHaveLength(2);
    expect(sides.every((part) => "points" in part && part.points.length === 2 && !part.closed && !part.fill && !!part.stroke)).toBe(true);
    // The two lines run along the sides of the fill.
    expect(sides.flatMap((part) => ("points" in part ? part.points : []))).toEqual(expect.arrayContaining((fill as { points: object[] }).points));
    expect(cone({ sides: true })).toHaveLength(3);
    expect(cone({ noFill: true })).toHaveLength(0);
  });

  it("draws a light without a cone as an upright bulb", () => {
    const light = item("light", "L");
    const round = (rotation: number) => planParts({ ...light, rotation, plan: { beam: "circle", radius: 50 } }, "#000000");
    expect(round(0)).toHaveLength(4);
    expect(round(90)).toEqual(round(0));
    // Not shown: the same bulb, without the circle around it.
    expect(planParts({ ...light, rotation: 90, plan: { beam: "none" } }, "#000000")).toEqual(round(0).slice(1));
    expect(planParts({ ...light, plan: {} }, "#000000")).toHaveLength(1);
  });

  it("saves and reads back the same, and drops links to what isn't there", () => {
    let p = onlyHere("2", findRoom(kitchen(), "R")!.sheet.marks, new Map([["T", "T2"]]))(onSheet(two, move("T", 50))(kitchen()));
    p = onSheet(one, updateMark("A", (mark) => withStop(withPosition(mark as ShapeMark, 0, { x: 400, y: 300 }), 0, { rotation: 45 })))(p);
    p = onSheet(one, addMarks([withTies(item("move", "M"), { from: "A" }), { ...item("axis", "X"), plan: { between: ["A", "B"], flip: true } }, { ...item("light", "L2"), plan: { light: "Lamp", models: ["1.2K HMI"], modifier: "octabox", beam: "circle", radius: 50, noFill: true, sides: true, textColor: "#FFFFFF", coneOpacityPct: 30 }, stroke: { pattern: "straight", widthPt: 3 }, fill: { color: "#112233", opacityPct: 50 }, outline: { color: "#FFFFFF", widthPt: 2 } }]))(p);
    const raw = JSON.parse(serializeProject(p));
    const read = readProjectJson(JSON.stringify(raw));
    expect(read.notices).toEqual([]);
    expect(read.project.rooms).toEqual(raw.rooms);
    expect(read.project.scenes[0]!.setups).toEqual(raw.scenes[0].setups);
    // Older projects typed the kind of light and its model in one field.
    const plans = (light: string) => {
      const old = JSON.parse(JSON.stringify(raw));
      const item = old.scenes[0].setups.flatMap((s: { plan?: { marks: { id: string; plan: object }[] } }) => s.plan?.marks ?? []).find((mark: { id: string }) => mark.id === "L2");
      item.plan = { light };
      return readProjectJson(JSON.stringify(old)).project.scenes[0]!.setups!.flatMap((s) => s.plan?.marks ?? []).flatMap((mark) => (mark.id === "L2" && mark.kind === "shape" ? [mark.plan] : []));
    };
    expect([plans("HMI"), plans("Tube")]).toEqual([[{ models: ["HMI"] }], [{ light: "Tube" }]]);
    raw.rooms = [];
    const lost = readProjectJson(JSON.stringify(raw)).project;
    expect(setup(lost, "2")).not.toHaveProperty("roomId");
    expect(setup(lost, "2")).not.toHaveProperty("hidden");
    expect(setup(lost, "2").plan!.marks[0]).not.toHaveProperty("from");
  });
});

describe("arrows tied to items", () => {
  it("follow their items without being changed themselves, and stay put when one is deleted", () => {
    const arrow = withTies(item("move", "M", 300, 400), { from: "A", to: "C2" });
    const p = onSheet(one, addMarks([item("camera", "C2", 600, 200), arrow]))(kitchen());
    const shown = (project: Project) => sheetView(project, one).marks.find((mark) => mark.id === "M") as ShapeMark;
    const kept = (project: Project) => setup(project, "1").plan!.marks.find((mark) => mark.id === "M");
    const moved = onSheet(one, shiftMarks(new Map([["C2", { dx: 0, dy: 100 }]])))(p);
    expect(kept(moved)).toBe(kept(p));
    expect(endsOf(shown(moved))[1].y).toBeGreaterThan(endsOf(shown(p))[1].y);
    const gone = onSheet(one, deleteMarks(["C2"]))(moved);
    expect(endsOf(shown(gone))[1].x).toBeCloseTo(endsOf(shown(moved))[1].x);
    expect(shown(gone).plan!.ties).toEqual({ from: "A" });
  });
});

describe("the 180° line", () => {
  const actor = (id: string, label: string, ax: number, ay: number): ShapeMark => ({ ...item("actor", id, ax, ay), plan: { label } });
  const axis: ShapeMark = { ...item("axis", "X"), plan: { between: ["A", "B"] } };

  it("runs through its actors and follows them, without being changed itself", () => {
    const p = onSheet(one, addMarks([actor("a", "A", 300, 300), actor("b", "b ", 500, 300), axis]))(kitchen().scenes[0] ? onSheet(one, deleteMarks(["A"]))(kitchen()) : kitchen());
    const line = (project: Project) => sheetView(project, one).marks.find((mark) => mark.id === "X") as ShapeMark;
    expect(endsOf(line(p)).map((q) => [Math.round(q.x), Math.round(q.y)])).toEqual([[0, 300], [792, 300]]);
    const moved = onSheet(one, move("b", 0))(p);
    expect(moved.rooms).toBe(p.rooms);
    const lower = onSheet(one, shiftMarks(new Map([["b", { dx: 0, dy: 200 }]])))(p);
    expect(lower.rooms).toBe(p.rooms);
    expect(line(lower).rotation).toBeCloseTo(45);
    // In a setup without those actors it stays where it was drawn.
    expect(shapeCenter(sheetView(p, two).marks.find((mark) => mark.id === "X") as ShapeMark)).toEqual({ x: 200, y: 200 });
    // Dragging it along with other marks changes nothing.
    expect(onSheet(one, move("X", 90))(p).rooms).toBe(p.rooms);
    // Its color can still be changed.
    const red = onSheet(one, updateMark("X", (mark) => ({ ...mark, color: "#FF0000" })))(p);
    expect(findRoom(red, "R")!.sheet.marks.find((mark) => mark.id === "X")).toEqual({ ...axis, color: "#FF0000" });
  });

  it("finds the cameras that cross it", () => {
    const drawn: ShapeMark = { ...axis, x: 0, y: 297, widthPt: 792, heightPt: 6, rotation: 0 };
    const cameras = [item("camera", "above", 400, 100), item("camera", "below", 400, 500), item("camera", "on", 400, 300)];
    expect([...camerasOver([...cameras, drawn])]).toEqual(["above"]);
    expect([...camerasOver([...cameras, { ...drawn, plan: { ...drawn.plan, flip: true } }])]).toEqual(["below"]);
  });
});
