import { beforeEach, describe, expect, it } from "vitest";
import * as commands from "../commands";
import { createScene, createShot } from "../model/defaults";
import * as edits from "../model/edits";
import { shotNumber } from "../model/numbering";
import type { LineMark } from "../model/types";
import { breakUndoGroup, freshProject, isProjectUnsaved, replaceProject, useProjectStore } from "./projectStore";
import { useSessionStore } from "./sessionStore";

const project = () => useProjectStore.getState().project;
const session = () => useSessionStore.getState();
const unsaved = () => isProjectUnsaved(useProjectStore.getState());
/** One undo step. */
const step = (edit: edits.Edit) => {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
};
/** Every shot with its number, in order: "1A a", "1B b"… */
const shots = () => project().scenes.flatMap((scene, i) => scene.shots.map((shot, j) => `${shotNumber(project(), i, j)} ${shot.id}`));
const line = (id: string, shotId?: string): LineMark => {
  const d = project().settings.markDefaults.line;
  return {
    id, kind: "line", page: 1, points: [{ x: 50, y: 100 }, { x: 50, y: 300 }], stroke: { ...d.stroke }, start: { ...d.start }, end: { ...d.end },
    caption: { ...d.caption, show: true }, ...(shotId ? { shotId } : { color: "#000000" }),
  };
};
const marks = () => project().marks as LineMark[];

/** Scene s1 with shots a, b and c; scene s2 with shot d. */
beforeEach(() => {
  replaceProject(freshProject());
  session().clearSelection();
  const scene = (id: string, ids: string[]) => ({ ...createScene(), id, shots: ids.map((shotId) => ({ ...createShot(project()), id: shotId, color: "#3366FF", followsColor: undefined })) });
  step(edits.addScene(scene("s1", ["a", "b", "c"])));
  step(edits.addScene(scene("s2", ["d"])));
});

describe("shot numbers follow the order", () => {
  it("when a shot moves within its scene, or to another", () => {
    expect(shots()).toEqual(["1A a", "1B b", "1C c", "2A d"]);
    step(edits.moveShot("c", "s1", 0));
    expect(shots()).toEqual(["1A c", "1B a", "1C b", "2A d"]);
    step(edits.moveShot("b", "s2", 0));
    expect(shots()).toEqual(["1A c", "1B a", "2A b", "2B d"]);
  });

  it("when scenes move, with the lines still linked", () => {
    step(edits.addMarks([line("l", "a")]));
    step(edits.moveScene("s2", 0));
    expect(shots()).toEqual(["1A d", "2A a", "2B b", "2C c"]);
    expect(marks()[0]!.shotId).toBe("a");
  });

  it("and unknown ids change nothing", () => {
    const before = project();
    step(edits.moveScene("nope", 0));
    step(edits.moveShot("nope", "s1", 0));
    step(edits.moveShot("a", "nope", 0));
    expect(project()).toBe(before);
  });
});

describe("deleting", () => {
  it("a shot leaves its lines where they are, unlinked, in the shot's color; undo links them again", () => {
    step(edits.addMarks([line("l", "a")]));
    step(edits.deleteShot("a"));
    expect(shots()).toEqual(["1A b", "1B c", "2A d"]);
    expect(marks()[0]).toMatchObject({ id: "l", color: "#3366FF" });
    expect(marks()[0]!.shotId).toBeUndefined();
    commands.undo();
    expect(shots()).toEqual(["1A a", "1B b", "1C c", "2A d"]);
    expect(marks()[0]!.shotId).toBe("a");
    commands.redo();
    expect(shots()).toEqual(["1A b", "1B c", "2A d"]);
  });

  it("a shot's lines takes only those", () => {
    step(edits.addMarks([line("a1", "a"), line("a2", "a"), line("b1", "b"), line("free")]));
    step(edits.deleteLinesForShot("a"));
    expect(marks().map((mark) => mark.id)).toEqual(["b1", "free"]);
  });

  it("the selected mark clears the selection", () => {
    step(edits.addMarks([line("one"), line("two")]));
    session().select("mark", "one");
    commands.deleteSelection();
    expect(marks().map((mark) => mark.id)).toEqual(["two"]);
    expect(session().selection).toBeNull();
  });
});

describe("copies of a line", () => {
  it("paste onto another page with a new id and the same shot", () => {
    step(edits.addMarks([line("l", "a")]));
    session().select("mark", "l");
    commands.copy();
    commands.paste(3);
    const [original, pasted] = marks();
    expect(pasted!.id).not.toBe(original!.id);
    expect(pasted).toMatchObject({ page: 3, shotId: "a", points: original!.points, stroke: original!.stroke });
    expect(session().selection).toMatchObject({ kind: "mark", ids: [pasted!.id] });
  });

  it("duplicate on the same page, picked", () => {
    step(edits.addMarks([line("l")]));
    session().select("mark", "l");
    commands.duplicateSelection();
    expect(marks()).toHaveLength(2);
    expect(marks()[1]!.page).toBe(1);
    expect(session().selection).toMatchObject({ kind: "mark", ids: [marks()[1]!.id] });
  });
});

describe("unsaved changes", () => {
  it("start with an edit and end when it is undone", () => {
    replaceProject(project());
    expect(unsaved()).toBe(false);
    step(edits.setName("Film"));
    expect(unsaved()).toBe(true);
    commands.undo();
    expect(unsaved()).toBe(false);
  });
});
