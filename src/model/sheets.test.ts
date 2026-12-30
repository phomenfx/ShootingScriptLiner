import { describe, expect, it } from "vitest";
import { buildProjectZip, readProjectFile } from "../io/projectFiles";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { putAsset } from "../lib/assetStore";
import { collectMarkFontFamilies } from "../lib/projectFonts";
import { touchesShape } from "../lib/shapeGeometry";
import { createProject, createScene, createShot } from "./defaults";
import { addMarks, deleteMarks, putGuide, updateShot } from "./edits";
import { addFrame, createFrame, UNORGANIZED } from "./frames";
import { insertOutline, outlineClipOf } from "./outlineClipboard";
import { lineCountsByShot } from "./shotList";
import { addSetup, createSetup, deleteSetup, duplicateSetup, findSetup } from "./setups";
import { changedDrawing, findSheet, frameSheet, onSheet, setupSheet, sheetView, updateSheet } from "./sheets";
import type { LineMark, Project, ShapeMark, TextMark } from "./types";

const shape = (id: string, patch: Partial<ShapeMark> = {}): ShapeMark => ({ id, kind: "shape", page: 1, shape: "rectangle", x: 100, y: 100, widthPt: 200, heightPt: 100, rotation: 0, color: "#111111", stroke: { pattern: "solid", widthPt: 2 }, ...patch });

function sample(): { project: Project; shotId: string; line: LineMark; note: TextMark } {
  const base = createProject();
  const scene = createScene();
  const shot = createShot(base);
  scene.shots.push(shot);
  const d = base.settings.markDefaults;
  const line: LineMark = { id: "L", kind: "line", page: 2, shotId: shot.id, points: [{ x: 50, y: 50 }, { x: 50, y: 400 }], stroke: d.line.stroke, start: d.line.start, end: d.line.end, caption: { ...d.line.caption, show: true } };
  const note: TextMark = { id: "N", kind: "text", page: 2, shotId: shot.id, x: 60, y: 60, show: true, style: d.text.style };
  const project = addSetup(scene.id, { ...createSetup("1-1"), id: "S" })({
    ...base,
    scenes: [scene],
    marks: [line, note],
    script: { fileName: "s.pdf", pageCount: 2, pages: [{ widthPt: 612, heightPt: 792, rotation: 0 }, { widthPt: 612, heightPt: 792, rotation: 0 }], fingerprint: "f" },
  });
  return { project, shotId: shot.id, line, note };
}

const plan = setupSheet("S");

describe("sheets", () => {
  it("on the script nothing is in between", () => {
    const { project } = sample();
    expect(sheetView(project, null)).toBe(project);
    const edit = addMarks([shape("A")]);
    expect(onSheet(null, edit)(project).marks).toHaveLength(3);
    expect(onSheet(null, (p) => p)(project)).toBe(project);
  });

  it("drawing on a plan leaves the script alone", () => {
    const { project, shotId } = sample();
    const next = onSheet(plan, addMarks([shape("A")]))(project);
    expect(next.marks).toBe(project.marks);
    expect(next.script).toBe(project.script);
    expect(findSetup(next, "S")!.setup.plan!.marks.map((m) => m.id)).toEqual(["A"]);
    expect(lineCountsByShot(next)).toEqual(lineCountsByShot(project));
    expect(sheetView(next, plan).marks).toHaveLength(1);
    expect(sheetView(next, plan)).toBe(sheetView(next, plan));
    const gone = onSheet(plan, deleteMarks(["A"]))(next);
    expect(findSheet(gone, plan)!.marks).toEqual([]);
    expect(gone.marks).toBe(project.marks);
    // Nothing done is nothing changed, and a missing sheet takes nothing.
    expect(onSheet(plan, (p) => p)(project)).toBe(project);
    expect(onSheet(setupSheet("gone"), addMarks([shape("A")]))(project).marks).toBe(project.marks);
    expect(updateSheet(null, (s) => ({ ...s, widthPt: 1 }))(project)).toBe(project);
    expect(updateShot(shotId, (s) => s)(project)).toBe(project);
  });

  it("marks pasted from the script lose their shot but keep what they said", () => {
    const { project, line, note } = sample();
    const next = onSheet(plan, addMarks([{ ...line, id: "L2" }, { ...note, id: "N2" }]))(project);
    const [l, n] = findSheet(next, plan)!.marks as [LineMark, TextMark];
    expect(l.shotId).toBeUndefined();
    expect(l.page).toBe(1);
    expect(l.color).toBeTruthy();
    expect(l.caption.text).toBeTruthy();
    expect(n.text).toBeTruthy();
  });

  it("settings changed while drawing on a sheet reach the project; guides stay with the sheet", () => {
    const { project } = sample();
    const next = onSheet(plan, (p) => putGuide({ id: "g", axis: "x", at: 90, page: 1 })({ ...p, name: "Renamed" }))(project);
    expect(next.name).toBe("Renamed");
    expect(next.guides).toBeUndefined();
    expect(findSheet(next, plan)!.guides).toEqual([{ id: "g", axis: "x", at: 90 }]);
  });

  it("copies of a setup or scene have a plan of their own, and deleting takes it along", () => {
    const { project } = sample();
    const drawn = onSheet(plan, addMarks([shape("A")]))(project);
    const copied = duplicateSetup("S", "S2")(drawn);
    const copy = findSheet(copied, setupSheet("S2"))!;
    expect(copy.marks).toHaveLength(1);
    expect(copy.marks[0]!.id).not.toBe("A");
    const scene = drawn.scenes[0]!;
    const pasted = insertOutline(drawn, outlineClipOf(drawn, "scene", [scene.id])!, { kind: "scene", id: scene.id }).project;
    expect(pasted.scenes[1]!.setups![0]!.plan!.marks[0]!.id).not.toBe("A");
    expect(findSheet(deleteSetup("S")(drawn), plan)).toBeUndefined();
  });

  it("an undo knows which page it changed", () => {
    const { project, shotId } = sample();
    const drawn = onSheet(plan, addMarks([shape("A")]))(project);
    expect(changedDrawing(project, drawn)).toEqual({ ref: "setup:S" });
    expect(changedDrawing(project, addMarks([shape("A")])(project))).toEqual({ ref: null });
    expect(changedDrawing(project, updateShot(shotId, (s) => ({ ...s, notes: "x" }))(project))).toBeUndefined();
    const frame = createFrame();
    const withFrame = addFrame(UNORGANIZED, frame)(project);
    expect(changedDrawing(withFrame, onSheet(frameSheet(frame.id), addMarks([shape("A")]))(withFrame))).toEqual({ ref: frameSheet(frame.id) });
  });

  it("saves and reads back the same, with the pictures and fonts sheets use", async () => {
    const { project } = sample();
    putAsset("P", new Blob([new Uint8Array([1])], { type: "image/png" }));
    const frame = createFrame();
    let p = addFrame(UNORGANIZED, frame)({ ...project, assets: [{ id: "P", name: "p.png", type: "image/png", widthPx: 1, heightPx: 1 }] });
    p = onSheet(frameSheet(frame.id), addMarks([{ id: "I", kind: "image", page: 1, x: 0, y: 0, widthPt: 10, assetId: "P" }, { ...sample().note, shotId: undefined, text: "hi", color: "#000000", style: { ...sample().note.style, font: "Odd Font" } }]))(p);
    p = onSheet(plan, addMarks([shape("A")]))(p);
    const json = serializeProject(p);
    expect(JSON.parse(json).version).toBe(3);
    const read = readProjectJson(json);
    expect(read.notices).toEqual([]);
    expect(read.project.looseFrames).toEqual(JSON.parse(json).looseFrames);
    expect(findSheet(read.project, plan)).toEqual(findSheet(p, plan));
    expect(collectMarkFontFamilies(p)).toContain("Odd Font");
    const zip = await buildProjectZip(p, null, () => new Blob([new Uint8Array([1])], { type: "image/png" }));
    expect(Object.keys((await readProjectFile(new File([zip], "p.zip"))).assets)).toEqual(["P"]);
    // A project without sheets is written as before.
    expect(serializeProject({ ...project, scenes: [] })).not.toContain("looseFrames");
  });

  it("damaged sheets are skipped piece by piece", () => {
    const { project } = sample();
    const raw = JSON.parse(serializeProject(updateSheet(plan, (sheet) => ({ ...sheet, marks: [shape("A")] }))(project)));
    raw.scenes[0].setups[0].plan = { widthPt: -4, marks: [{ kind: "line" }, null] };
    const read = readProjectJson(JSON.stringify(raw));
    expect(findSheet(read.project, plan)).toEqual({ widthPt: 792, heightPt: 612, marks: [] });
    expect(read.notices).toHaveLength(2);
  });

  it("whole storyboard pages of older saves open as frames, once", () => {
    const { project } = sample();
    const page = (id: string, marks: unknown[]) => ({ id, name: `Page ${id}`, sheet: { widthPt: 960, heightPt: 1080, marks } });
    const raw = { ...JSON.parse(serializeProject(project)), boards: [page("1", [shape("A", { x: 0, y: 0, widthPt: 960, heightPt: 1080 })]), page("2", [])] };
    const read = readProjectJson(JSON.stringify(raw));
    // A frame is 480 x 270 points: the page is a quarter of its size, in the middle.
    expect(read.project.looseFrames).toMatchObject([{ id: "1", caption: "Page 1", marks: [{ x: 120, y: 0, widthPt: 240, heightPt: 270, stroke: { widthPt: 0.5 } }] }]);
    expect(read.notices).toEqual(["A storyboard page is now a frame in Unorganized, on the Storyboards tab."]);
    const again = readProjectJson(serializeProject(read.project));
    expect(again.project.looseFrames).toEqual(read.project.looseFrames);
    expect(again.notices).toEqual([]);
  });
});

it("the eraser takes what is drawn, not the empty middle of an outline", () => {
  const { project } = sample();
  const at = (x: number, y: number, s: ShapeMark) => touchesShape(project, s, { x, y }, 4);
  expect(at(100, 150, shape("A"))).toBe(true);
  expect(at(200, 150, shape("A"))).toBe(false);
  expect(at(200, 150, shape("A", { fill: { opacityPct: 50 } }))).toBe(true);
  expect(at(400, 150, shape("A", { fill: { opacityPct: 50 } }))).toBe(false);
});
