import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import type { Edit } from "./edits";
import { dropSetup, dropShot, listOutline, type ShotDrop } from "./outline";
import type { Project, Shot } from "./types";

const shot = (id: string, setupId?: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...(setupId ? { setupId } : {}), ...more });

/** A kitchen with a and d in setup 1-1, b in 1-2, c alone and 1-3 empty. A scene with e alone, on no day. */
function sample(): Project {
  const project = createProject();
  const kitchen = createScene();
  project.scenes = [
    {
      ...kitchen,
      id: "k",
      heading: { ...kitchen.heading, indicator: "INT.", location: "KITCHEN", time: "DAY" },
      setups: [
        { id: "x", name: "1-1", description: "From the hall side", defaults: {} },
        { id: "y", name: "1-2", defaults: {} },
        { id: "z", name: "1-3", defaults: {} },
      ],
      shots: [shot("a", "x"), shot("b", "y", { subject: "Alice" }), shot("c", undefined, { subject: "Anna" }), shot("d", "x")],
    },
    { ...createScene(), id: "p", shots: [shot("e")] },
  ];
  project.days = [{ id: "one", items: [{ shotId: "a" }, { shotId: "b" }, { shotId: "c" }] }];
  return project;
}

/** Each scene as "1: 1-1(1A 1D) 1-2(1B) 1-3() 1C". */
const listed = (...args: Parameters<typeof listOutline>) =>
  listOutline(...args).map(({ number, setups, loose }) => `${number}: ${[...setups.map(({ setup, shots }) => `${setup.name}(${shots.map((one) => one.id).join(" ")})`), ...loose.map((one) => one.id)].join(" ")}`);

describe("the Outliner", () => {
  it("has each scene's setups with their shots in them, then its loose shots", () => {
    expect(listed(sample())).toEqual(["1: 1-1(1A 1D) 1-2(1B) 1-3() 1C", "2: 2A"]);
    expect(listOutline(sample())[0]!.shots.map(({ id }) => id)).toEqual(["1A", "1D", "1B", "1C"]);
  });

  it("is in shot order without setups", () => {
    expect(listed(sample(), "", { grouped: false })).toEqual(["1: 1A 1B 1C 1D", "2: 2A"]);
  });

  it("searches setups by name, description, shots and scene heading", () => {
    expect(listed(sample(), "hall")).toEqual(["1: 1-1(1A 1D)"]);
    expect(listed(sample(), "1-2")).toEqual(["1: 1-2(1B)"]);
    expect(listed(sample(), "1d")).toEqual(["1: 1-1(1D)"]);
    expect(listed(sample(), "alice")).toEqual(["1: 1-2(1B)"]);
    expect(listed(sample(), "anna")).toEqual(["1: 1C"]);
    expect(listed(sample(), "kitchen")).toEqual(["1: 1-1(1A 1D) 1-2(1B) 1-3() 1C"]);
    expect(listed(sample(), "nowhere")).toEqual([]);
  });

  it("can show only what is on no day", () => {
    expect(listed(sample(), "", { unplaced: true })).toEqual(["1: 1-1(1D) 1-3()", "2: 2A"]);
    expect(listOutline(sample(), "", { unplaced: true })[0]!.items).toEqual(["d", "z"]);
  });

  it("says what stands for a row on a day", () => {
    const [kitchen] = listOutline(sample());
    expect(kitchen!.items).toEqual(["a", "d", "b", "c", "z"]);
    expect(kitchen!.setups.map(({ items }) => items)).toEqual([["a", "d"], ["b"], ["z"]]);
  });
});

describe("dropping in the Outliner", () => {
  const shots = (project: Project) => project.scenes.map((scene) => scene.shots.map(({ id, setupId }) => (setupId ? `${id}:${setupId}` : id)).join(" "));
  const drop = (id: string, to: ShotDrop, grouped = true) => shots(dropShot(id, to, grouped)(sample()));

  it("puts a shot in the place of another one of its setup", () => {
    expect(drop("d", { sceneId: "k", setupId: "x", shotId: "a" })).toEqual(["d:x a:x b:y c", "e"]);
    expect(drop("a", { sceneId: "k", setupId: "x", shotId: "d" })).toEqual(["b:y c d:x a:x", "e"]);
  });

  it("puts a shot in the setup it is dropped in, in front of the shot it is dropped on", () => {
    expect(drop("c", { sceneId: "k", setupId: "x", shotId: "d" })).toEqual(["a:x b:y c:x d:x", "e"]);
    expect(drop("b", { sceneId: "k", shotId: "c" })).toEqual(["a:x b c d:x", "e"]);
  });

  it("keeps a shot's number when it goes in or out of a setup of its scene", () => {
    expect(drop("c", { sceneId: "k", setupId: "z" })).toEqual(["a:x b:y c:z d:x", "e"]);
    expect(drop("a", { sceneId: "k" })).toEqual(["a b:y c d:x", "e"]);
  });

  it("takes a shot to another scene, after the shots of a setup there", () => {
    expect(drop("e", { sceneId: "k", setupId: "y" })).toEqual(["a:x b:y e:y c d:x", ""]);
    expect(drop("a", { sceneId: "p" })).toEqual(["b:y c d:x", "e a"]);
  });

  it("only moves a shot while setups don't show", () => {
    expect(drop("a", { sceneId: "k", shotId: "c" }, false)).toEqual(["b:y c a:x d:x", "e"]);
    expect(drop("a", { sceneId: "k" }, false)).toEqual(["b:y c d:x a:x", "e"]);
  });

  it("puts a setup in the place of another one of its scene", () => {
    const order = (edit: Edit) => edit(sample()).scenes[0]!.setups!.map(({ id }) => id).join("");
    expect([order(dropSetup("x", "z")), order(dropSetup("z", "x")), order(dropSetup("x", "x")), order(dropSetup("x", "none"))]).toEqual(["yzx", "zxy", "xyz", "xyz"]);
  });
});
