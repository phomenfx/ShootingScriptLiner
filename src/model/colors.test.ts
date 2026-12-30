import { beforeEach, describe, expect, it } from "vitest";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { replaceProject, useProjectStore } from "../stores/projectStore";
import { DEFAULT_COLOR, setupColor, SWATCHES } from "./colors";
import { createProject, createScene, createShot } from "./defaults";
import { addScene, addShot, updateSettings, type Edit } from "./edits";
import { colorSource, followColor, recolor } from "./recolor";
import { createSetup, deleteSetup, linkShot } from "./setups";
import type { Project } from "./types";

const now = () => useProjectStore.getState().project;
const step = (edit: Edit) => useProjectStore.getState().apply(edit);
const [RED, BLUE, GREEN] = ["#AA0000", "#0000AA", "#00AA00"];
const add = (id: string) => step(addShot("k", { ...createShot(now()), id }));
/** The colors of the scene, its setups and its shots. */
const colors = (project: Project = now()) => {
  const scene = project.scenes[0]!;
  return [scene.color, scene.setups!.map((setup) => setupColor(project, scene, setup)).join(), scene.shots.map((shot) => shot.color).join()];
};

describe("colors pass down", () => {
  // Shot a is in setup x, and shot b in none.
  beforeEach(() => {
    replaceProject({ ...createProject(), scenes: [{ ...createScene(), id: "k", color: RED, setups: [{ ...createSetup("1-1"), id: "x" }] }] });
    for (const id of ["a", "b"]) add(id);
    step(linkShot("a", "x"));
  });

  it("from the scene to its setups and shots", () => {
    expect(colors()).toEqual([RED, RED, `${RED},${RED}`]);
    step((p) => recolor(p, { kind: "scene", ids: ["k"] }, BLUE));
    expect(colors()).toEqual([BLUE, BLUE, `${BLUE},${BLUE}`]);
  });

  it("from a setup to its shots only, and to those that join it", () => {
    step((p) => recolor(p, { kind: "setup", ids: ["x"] }, BLUE));
    expect(colors()).toEqual([RED, BLUE, `${BLUE},${RED}`]);
    step(linkShot("b", "x"));
    expect(colors()).toEqual([RED, BLUE, `${BLUE},${BLUE}`]);
    step(deleteSetup("x"));
    expect(now().scenes[0]!.shots.map((shot) => shot.color)).toEqual([RED, RED]);
  });

  it("not to a shot or setup with its own", () => {
    step((p) => recolor(p, { kind: "shot", ids: ["a"] }, GREEN));
    step((p) => recolor(p, { kind: "setup", ids: ["x"] }, BLUE));
    step((p) => recolor(p, { kind: "scene", ids: ["k"] }, "#123456"));
    expect(colors()).toEqual(["#123456", BLUE, `${GREEN},#123456`]);
  });

  it("again once locked, and stay as they are when unlocked", () => {
    expect([colorSource(now(), "shot", "a"), colorSource(now(), "shot", "b"), colorSource(now(), "setup", "x")]).toEqual(["setup", "scene", "scene"]);
    step((p) => followColor(followColor(p, { kind: "shot", ids: ["a"] }, false), { kind: "setup", ids: ["x"] }, false));
    expect(colors()).toEqual([RED, RED, `${RED},${RED}`]);
    step((p) => recolor(p, { kind: "scene", ids: ["k"] }, BLUE));
    expect(colors()).toEqual([BLUE, RED, `${RED},${BLUE}`]);
    step((p) => followColor(followColor(p, { kind: "setup", ids: ["x"] }, true), { kind: "shot", ids: ["a"] }, true));
    expect(colors()).toEqual([BLUE, BLUE, `${BLUE},${BLUE}`]);
  });

  it("the same after saving and opening", () => {
    step((p) => recolor(p, { kind: "setup", ids: ["x"] }, BLUE));
    expect(readProjectJson(serializeProject(now())).project.scenes).toEqual(now().scenes);
  });

  it("and the default color is only where a new scene starts", () => {
    step(updateSettings((s) => ({ ...s, general: { ...s.general, newShotColor: GREEN } })));
    expect(colors()).toEqual([RED, RED, `${RED},${RED}`]);
    step((p) => ({ ...p, scenes: [...p.scenes, { ...createScene(), id: "p" }] }));
    expect(now().scenes[1]!.color).toBe(GREEN);
  });
});

describe("a project from before scenes had colors", () => {
  it("keeps every shot's color, and gives scenes and setups those of their first shots", () => {
    const old = JSON.parse(serializeProject(createProject()));
    const shot = (id: string, color: string, setupId?: string) => ({ id, color, ...(setupId ? { setupId } : {}) });
    old.scenes = [{ id: "k", setups: [{ id: "x", name: "1-1" }, { id: "y", name: "1-2" }], shots: [shot("a", RED, "x"), shot("b", BLUE, "y"), shot("c", GREEN, "y")] }];
    const { project } = readProjectJson(JSON.stringify(old));
    expect(colors(project)).toEqual([RED, `${RED},${BLUE}`, `${RED},${BLUE},${GREEN}`]);
    replaceProject(project);
    step((p) => recolor(p, { kind: "scene", ids: ["k"] }, "#123456"));
    expect(colors()).toEqual(["#123456", `#123456,${BLUE}`, `${RED},${BLUE},${GREEN}`]);
  });
});

describe("new scenes", () => {
  const fresh = (id: string) => ({ ...createScene(), id });
  const sceneColors = () => now().scenes.map((scene) => scene.color);

  it("take the next color in the bar, and start over before the gray and black", () => {
    replaceProject(createProject());
    step(addScene(fresh("a")));
    // Several at once count on too.
    step((p) => ({ ...p, scenes: [...p.scenes, fresh("b"), fresh("c")] }));
    expect(sceneColors()).toEqual(SWATCHES.slice(0, 3));
    step((p) => recolor(p, { kind: "scene", ids: ["c"] }, SWATCHES[9]!));
    step(addScene(fresh("d")));
    expect(sceneColors().at(-1)).toBe(DEFAULT_COLOR);
    // They keep theirs when another is added.
    expect(sceneColors().slice(0, 2)).toEqual(SWATCHES.slice(0, 2));
  });

  it("start with the default color once one was chosen", () => {
    replaceProject(createProject());
    step(updateSettings((s) => ({ ...s, general: { ...s.general, newShotColor: BLUE } })));
    for (const id of ["a", "b"]) step(addScene(fresh(id)));
    expect(sceneColors()).toEqual([BLUE, BLUE]);
  });
});
