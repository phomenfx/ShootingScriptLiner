import { describe, expect, it } from "vitest";
import { buildProjectZip, readProjectFile } from "../io/projectFiles";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { inkLine, inkShape, moveArrows, shadeColor } from "../lib/ink";
import { createProject, createScene, createShot } from "./defaults";
import { addMarks, deleteShot, moveShot, updateSettings, updateShot } from "./edits";
import {
  addFrame,
  addFrameForShot,
  allFrames,
  createFrame,
  findFrame,
  frameCaption,
  frameLabel,
  framesForShots,
  frameSize,
  frameText,
  linkFrame,
  moveFrames,
  newDrawing,
  newPicture,
  NOT_LINKED,
  pictureLook,
  pictureOf,
  setFrameCaption,
  setFrameShape,
  setPicture,
  setPictureLook,
  shotForFrame,
  shotsWithoutFrames,
  sceneFrames,
  toggleFrameField,
  UNORGANIZED,
} from "./frames";
import { insertOutline, outlineClipOf } from "./outlineClipboard";
import { changedDrawing, frameSheet, onSheet, sheetView } from "./sheets";
import type { Frame, Project, ShapeMark } from "./types";

const box = (id: string, patch: Partial<ShapeMark> = {}): ShapeMark => ({ id, kind: "shape", page: 1, shape: "rectangle", x: 100, y: 100, widthPt: 100, heightPt: 50, rotation: 0, color: "#111111", stroke: { pattern: "straight", widthPt: 2 }, ...patch });
const frame = (id: string, shotId?: string): Frame => ({ ...createFrame(shotId), id });

/** Two scenes: one with shots A, B and C, one with D. */
function sample(): Project {
  const base = createProject();
  const shots = ["A", "B", "C", "D"].map((id) => ({ ...createShot(base), id }));
  return { ...base, scenes: [{ ...createScene(), id: "1", shots: shots.slice(0, 3) }, { ...createScene(), id: "2", shots: shots.slice(3) }], assets: [{ id: "pic", name: "p.png", type: "image/png", widthPx: 1000, heightPx: 1000 }] };
}
const ids = (project: Project, scene = 0) => (project.scenes[scene]!.frames ?? []).map((one) => one.id);
const shotOrder = (project: Project) => project.scenes.map((scene) => scene.shots.map((shot) => shot.id).join("")).join("/");

describe("storyboard frames", () => {
  it("are numbered in their own order, in the project's number style", () => {
    let p = sample();
    for (const one of [frame("a", "B"), frame("loose"), frame("b", "B"), frame("c", "A")]) p = addFrame("1", one)(p);
    expect(["a", "loose", "b", "c"].map((id) => frameLabel(p, id))).toEqual(["1B", NOT_LINKED, "1B.2", "1A"]);
    p = moveFrames(["b"], { home: "1", before: "a" })(p);
    expect(["a", "b"].map((id) => frameLabel(p, id))).toEqual(["1B.2", "1B"]);
    p = updateSettings((s) => ({ ...s, general: { ...s.general, shotIdStyle: "decimal" } }))(p);
    expect(["a", "b"].map((id) => frameLabel(p, id))).toEqual(["1.2-2", "1.2"]);
  });

  it("start in shot order, and moving one never changes the shot list", () => {
    let p = framesForShots()(sample());
    expect(allFrames(p).map((one) => one.shotId)).toEqual(["A", "B", "C", "D"]);
    expect(shotsWithoutFrames(p)).toEqual([]);
    expect(framesForShots()(p)).toBe(p);
    const [first, , third] = ids(p) as [string, string, string];
    p = moveFrames([third], { home: "1", before: first })(p);
    expect(ids(p)[0]).toBe(third);
    expect(shotOrder(p)).toBe("ABC/D");
    // Dropped where it is, nothing changes.
    expect(moveFrames([third], { home: "1", before: first })(p)).toBe(p);
    // Another frame of a shot comes after the ones it has.
    const more = addFrameForShot(frame("more", "A"))(framesForShots("1")(sample()));
    expect(ids(more)[1]).toBe("more");
  });

  it("follow their shot to another scene, and stay when it is deleted", () => {
    const start = updateShot("B", (shot) => ({ ...shot, notes: "Reads the letter" }))(framesForShots()(sample()));
    const id = ids(start)[1]!;
    const moved = moveShot("B", "2", 0)(start);
    expect(shotOrder(moved)).toBe("AC/BD");
    expect(ids(moved, 1)[0]).toBe(id);
    expect(frameLabel(moved, id)).toBe("2A");
    const gone = deleteShot("B")(start);
    expect(findFrame(gone, id)!.frame.shotId).toBeUndefined();
    expect(frameCaption(gone, findFrame(gone, id)!.frame)).toBe("Reads the letter");
  });

  it("say what their shot says until they have a caption", () => {
    let p = addFrame("1", frame("f", "A"))(updateShot("A", (shot) => ({ ...shot, subject: "Ana", type: "CU" }))(sample()));
    const text = () => frameText(p, findFrame(p, "f")!.frame);
    expect(text().number).toBe("1A");
    expect(text().details).toContain("CU");
    expect(text().caption).toBe("Ana");
    p = setFrameCaption("f", "Ana turns")(p);
    expect(text().caption).toBe("Ana turns");
    p = toggleFrameField("caption")(p);
    expect(text().caption).toBeUndefined();
    p = linkFrame("f", undefined)(p);
    expect(findFrame(p, "f")!.frame).not.toHaveProperty("shotId");
  });

  it("make a new shot after the one before", () => {
    const base = sample();
    let p = addFrame("1", frame("f"), 1)(addFrame("1", frame("a", "A"))(base));
    p = shotForFrame("f", { ...createShot(p), id: "new" })(setFrameCaption("f", "The door opens")(p));
    expect(shotOrder(p)).toBe("AnewBC/D");
    expect(p.scenes[0]!.shots[1]!.notes).toBe("The door opens");
    expect(frameLabel(p, "f")).toBe("1B");
    expect(findFrame(p, "f")!.frame.caption).toBeUndefined();
  });

  it("are copied with their scene, linked to the copied shots", () => {
    const p = addFrame("1", { ...frame("f", "A"), marks: [box("m")] })(sample());
    const next = insertOutline(p, outlineClipOf(p, "scene", ["1"])!, { kind: "scene", id: "1" }).project;
    const copy = next.scenes[1]!;
    expect(copy.frames).toHaveLength(1);
    expect(copy.frames![0]!.id).not.toBe("f");
    expect(copy.frames![0]!.shotId).toBe(copy.shots[0]!.id);
    expect(copy.frames![0]!.marks[0]!.id).not.toBe("m");
  });
});

describe("moving frames", () => {
  const drawn = (id: string, shotId?: string): Frame => ({ ...frame(id, shotId), marks: [box(`${id}-m`)] });
  const loose = (p: Project) => (p.looseFrames ?? []).map((one) => one.id);
  /** Three drawings in no scene, and a blank frame for shot B. */
  const imported = () => ["x", "y", "z"].reduce((p, id) => addFrame(UNORGANIZED, drawn(id))(p), addFrame("1", { ...frame("blank", "B"), caption: "At the door" })(sample()));

  it("keeps drawings in no scene first, and out of what is presented", () => {
    const p = imported();
    expect(allFrames(p).map((one) => one.id)).toEqual(["x", "y", "z", "blank"]);
    expect(sceneFrames(p).map((one) => one.id)).toEqual(["blank"]);
    expect(findFrame(p, "y")).toMatchObject({ home: UNORGANIZED, frameIndex: 1 });
    expect(frameLabel(p, "x")).toBe(NOT_LINKED);
  });

  it("puts several in a scene in their order, and the list goes when it is empty", () => {
    let p = moveFrames(["z", "x"], { home: "1", before: "blank" })(imported());
    expect(ids(p)).toEqual(["x", "z", "blank"]);
    expect(loose(p)).toEqual(["y"]);
    p = moveFrames(["y"], { home: "2" })(p);
    expect(ids(p, 1)).toEqual(["y"]);
    expect(p).not.toHaveProperty("looseFrames");
    // Before one that moves along: before the next that stays.
    expect(ids(moveFrames(["x", "z"], { home: "1", before: "x" })(p))).toEqual(["x", "z", "blank"]);
    expect(moveFrames(["x"], { home: "gone" })(p)).toBe(p);
  });

  it("fills a shot's empty frame first, and then comes after it", () => {
    const p = moveFrames(["x", "y"], { shotId: "B" })(imported());
    expect(ids(p)).toEqual(["x", "y"]);
    expect(["x", "y"].map((id) => frameLabel(p, id))).toEqual(["1B", "1B.2"]);
    // What was written under the empty one stays.
    expect(findFrame(p, "x")!.frame.caption).toBe("At the door");
    // One of the same scene keeps its place, and an empty one takes nobody else's.
    const own = moveFrames(["f"], { shotId: "A" })(addFrame("1", drawn("f"))(p));
    expect(ids(own)).toEqual(["x", "y", "f"]);
    expect(frameLabel(own, "f")).toBe("1A");
    const empty = moveFrames(["e"], { shotId: "B" })(addFrame(UNORGANIZED, frame("e"))(imported()));
    expect(ids(empty)).toEqual(["blank", "e"]);
  });

  it("to another scene lose their shot, and keep what they said", () => {
    const start = addFrame("1", drawn("f", "A"))(updateShot("A", (shot) => ({ ...shot, notes: "She waits" }))(sample()));
    for (const home of ["2", UNORGANIZED]) {
      const { frame: moved } = findFrame(moveFrames(["f"], { home })(start), "f")!;
      expect(moved.shotId).toBeUndefined();
      expect(moved.caption).toBe("She waits");
    }
  });

  it("make a new shot at the end of a scene, without renumbering the others", () => {
    const start = imported();
    const p = moveFrames(["x", "y"], { home: "1", newShot: { ...createShot(start), id: "new" } })(start);
    expect(shotOrder(p)).toBe("ABCnew/D");
    expect(["x", "y"].map((id) => frameLabel(p, id))).toEqual(["1D", "1D.2"]);
  });

  it("are saved while they are in no scene, never linked", () => {
    const p = imported();
    const saved = JSON.parse(serializeProject(p));
    expect(saved.version).toBe(3);
    expect(readProjectJson(JSON.stringify(saved)).project.looseFrames).toEqual(p.looseFrames);
    saved.looseFrames[0].shotId = "A";
    expect(readProjectJson(JSON.stringify(saved)).project.looseFrames).toEqual(p.looseFrames);
    expect(serializeProject(sample())).not.toContain("looseFrames");
  });

  it("show a drawing whole when filling the frame would cut it off", () => {
    const size = frameSize(sample());
    expect(newDrawing("pic", size, 9 / 16).picture).toBe("fill");
    expect(newDrawing("pic", size, 0.52).picture).toBe("fill");
    expect(newDrawing("pic", size, 3 / 4).picture).toBe("fit");
  });
});

describe("pictures and drawing on frames", () => {
  const drawn = () => {
    const p = addFrame("1", frame("f", "A"))(sample());
    return setPicture("f", newPicture("pic", frameSize(p), 1))(p);
  };
  const picture = (p: Project) => pictureOf(findFrame(p, "f")!.frame.marks)!;

  it("fill the frame, or show whole, and zoom and move from there", () => {
    let p = drawn();
    const size = frameSize(p);
    expect(size).toEqual({ widthPt: 480, heightPt: 270 });
    expect(picture(p)).toMatchObject({ picture: "fill", x: 0, y: -105, widthPt: 480 });
    p = setPictureLook("f", { down: -1 })(p);
    expect(picture(p).y).toBeCloseTo(-210);
    expect(pictureLook(picture(p), size, 1)).toMatchObject({ fit: "fill", zoom: 1, across: 0, down: -1 });
    p = setPictureLook("f", { fit: "fit", down: 0 })(p);
    expect(picture(p)).toMatchObject({ picture: "fit", widthPt: 270, x: 105, y: 0 });
    // A second picture takes the place of the first.
    p = setPicture("f", newPicture("pic", size, 1))(p);
    expect(findFrame(p, "f")!.frame.marks).toHaveLength(1);
  });

  it("another frame shape keeps drawings in the middle and pictures filling", () => {
    const p = setFrameShape("2.39")(onSheet(frameSheet("f"), addMarks([box("m", { y: 110 })]))(drawn()));
    const size = frameSize(p);
    expect(size.heightPt).toBe(201);
    const mark = findFrame(p, "f")!.frame.marks[1] as ShapeMark;
    expect(mark.y + mark.heightPt / 2).toBeCloseTo(size.heightPt / 2);
    expect(picture(p).y + 240).toBeCloseTo(size.heightPt / 2);
    expect(setFrameShape("2.39")(p)).toBe(p);
  });

  it("drawing on one leaves the script alone, and undo knows where it was", () => {
    const before = drawn();
    const after = onSheet(frameSheet("f"), addMarks([box("m")]))(before);
    expect(after.marks).toBe(before.marks);
    expect(sheetView(after, frameSheet("f")).marks).toHaveLength(2);
    expect(changedDrawing(before, after, null)?.ref).toBe(frameSheet("f"));
  });

  it("are saved and read back", async () => {
    let p = onSheet(frameSheet("f"), addMarks([box("m", { shape: "push" })]))(drawn());
    p = toggleFrameField("lens")(setFrameShape("4:3")(addFrame("2", setLoose())(p)));
    const saved = serializeProject(p);
    expect(JSON.parse(saved).version).toBe(3);
    const back = readProjectJson(saved).project;
    expect(back.scenes.map((scene) => scene.frames)).toEqual(p.scenes.map((scene) => scene.frames));
    expect(back.settings.storyboard).toEqual(p.settings.storyboard);
    // The picture goes into the file with it.
    const zip = await buildProjectZip(p, null, () => new Blob([new Uint8Array([1])], { type: "image/png" }));
    expect(Object.keys((await readProjectFile(new File([zip], "p.zip"))).assets)).toEqual(["pic"]);
    // A project without frames says nothing about them.
    expect(serializeProject(sample())).not.toContain('"frames"');
  });
  const setLoose = (): Frame => ({ ...frame("loose"), caption: "Someone waits" });

  it("ink gives marks its color and width, and shades lie behind", () => {
    const ink = { color: "#1E63C4", widthPt: 6 };
    expect(inkShape(box("m", { fill: { opacityPct: 50 } }), ink)).toMatchObject({ color: "#1E63C4", stroke: { widthPt: 6 } });
    const shade = inkShape(box("m"), { color: "#000000", widthPt: 18, shade: true }, true);
    expect(shade).toMatchObject({ level: -1, stroke: { widthPt: 18 }, color: shadeColor("#000000") });
    expect(shadeColor("#000000")).toBe("#B8B8B8");
    const arrow = inkLine(sample(), [{ x: 0, y: 0 }, { x: 50, y: 0 }], ink, true);
    expect(arrow.end.type).toBe("arrow");
    expect(arrow.caption.show).toBe(false);
  });

  it("camera move boxes have arrows between the frame's corners and theirs", () => {
    const page = { widthPt: 480, heightPt: 270 };
    const push = box("m", { shape: "push", x: 120, y: 67.5, widthPt: 240, heightPt: 135 });
    const [into] = moveArrows(push, page);
    expect(into!.from).toEqual({ x: 0, y: 0 });
    expect(into!.head[0]).toEqual({ x: 120, y: 67.5 });
    const [out] = moveArrows({ ...push, shape: "pull" }, page);
    expect(out!.from).toEqual({ x: 120, y: 67.5 });
    expect(out!.head[0]).toEqual({ x: 0, y: 0 });
    expect(moveArrows(box("m"), page)).toEqual([]);
  });
});
