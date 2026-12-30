import { beforeEach, describe, expect, it } from "vitest";
import * as commands from "./index";
import { createProject, createScene } from "../model/defaults";
import { findShot } from "../model/edits";
import { shotIdLabel } from "../model/shotList";
import type { Shot } from "../model/types";
import { replaceProject, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

const session = () => useSessionStore.getState();
const project = () => useProjectStore.getState().project;
const shot = (id: string): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice" });
const heading = (location: string) => ({ indicator: "INT.", location, time: "DAY" });
const headings = ["HALL", "ROOF", "STAIRS"].map((location, i) => ({ heading: heading(location), page: i + 1, top: 0.1 }));
const label = (id: string) => {
  const { sceneIndex, shotIndex } = findShot(project(), id)!;
  return shotIdLabel(project(), sceneIndex, shotIndex);
};

/** Three scenes, one on each page of the script. */
beforeEach(() => {
  const p = createProject();
  p.scenes = headings.map((one, i) => ({ ...createScene({ ...one.heading }), id: `s${i + 1}` }));
  replaceProject(p);
  session().reset();
});

describe("a new shot for a line", () => {
  const draw = (page: number, found = headings) => {
    const start = { page, y: 0.5, headings: found };
    const said = commands.nextShotLabel(start);
    const id = commands.newShotForLine(start);
    expect(said).toBe(label(id));
    return said;
  };

  it("goes in the scene the line starts in, with nothing picked", () => {
    expect([draw(1), draw(3), draw(2), draw(1)]).toEqual(["1A", "3A", "2A", "1B"]);
  });

  it("follows the shot in hand in the same scene, and leaves it for another", () => {
    commands.newShotForLine({ page: 1, y: 0.5, headings });
    const second = commands.newShotForLine({ page: 1, y: 0.5, headings });
    session().select("shot", project().scenes[0]!.shots[0]!.id);
    expect([draw(1), label(second), draw(2)]).toEqual(["1B", "1C", "2A"]);
  });

  it("goes by what is picked, then the last scene, when the script has no headings", () => {
    session().select("scene", "s1");
    expect(draw(3, [])).toBe("1A");
    session().clearSelection();
    expect(draw(1, [])).toBe("3A");
  });

  it("can be given to marks that have none, as one step", async () => {
    const script = { fileName: "", pages: [{ widthPt: 612, heightPt: 792 }] } as never;
    const mark = (id: string) => ({ id, kind: "shape", shape: "rect", page: 1, x: 10, y: 10, widthPt: 5, heightPt: 5, color: "#ff0000" }) as never;
    useProjectStore.getState().apply((p) => ({ ...p, script, marks: [mark("m"), mark("n")] }));
    const before = project();
    session().select("scene", "s2");
    await commands.linkMarksToNewShot(["m", "n"]);
    const [added] = project().scenes[1]!.shots;
    expect(project().marks.map((one) => "shotId" in one && one.shotId)).toEqual([added!.id, added!.id]);
    commands.undo();
    expect(project()).toEqual(before);
  });
});

describe("a new shot for a line that has one", () => {
  it("goes last in its scene, so no other shot changes its number", async () => {
    const script = { fileName: "", pages: [{ widthPt: 612, heightPt: 792 }] } as never;
    useProjectStore.getState().apply((p) => ({ ...p, script, scenes: [{ ...p.scenes[0]!, shots: [shot("a"), shot("b")] }], marks: [{ id: "m", kind: "shape", shape: "rect", page: 1, x: 1, y: 1, widthPt: 5, heightPt: 5, shotId: "a" } as never] }));
    session().select("mark", "m");
    await commands.linkMarksToNewShot(["m"]);
    expect([label("a"), label("b"), label((project().marks[0] as { shotId: string }).shotId)]).toEqual(["1A", "1B", "1C"]);
  });
});

describe("several picked shots", () => {
  it("are all hidden", () => {
    useProjectStore.getState().apply((p) => ({ ...p, scenes: [{ ...p.scenes[0]!, shots: [shot("a"), shot("b"), shot("c")] }] }));
    session().selectMany("shot", ["a", "c"]);
    commands.hideSelectedShot();
    expect(project().scenes[0]!.shots.map((one) => one.visible)).toEqual([false, true, false]);
  });
});
