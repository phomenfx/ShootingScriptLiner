import { describe, expect, it } from "vitest";
import { describeLinks } from "../commands/setups";
import { readProjectJson } from "../io/readProject";
import { buildShotListRows } from "../io/shotListCsv";
import { serializeProject } from "../io/writeProject";
import { effectiveShot, shotCaption } from "./captions";
import { createProject, createScene } from "./defaults";
import { deleteScene, findShot, setShotOwn, type Edit } from "./edits";
import { insertOutline, outlineClipOf } from "./outlineClipboard";
import { guessMapping, planImport } from "./shotImport";
import { moveInShooting, setDayValue, setupsInShooting } from "./schedule";
import {
  addSetup,
  createSetup,
  deleteSetup,
  duplicateSetup,
  findSetup,
  linkShot,
  linkShotByName,
  linkShots,
  moveInScene,
  nextSetupName,
  pickCamera,
  sceneMinutes,
  setCameraLenses,
  setFollowedCameras,
  setSetupValue,
  setupOf,
  setupsInScript,
  shotMinutes,
} from "./setups";
import { renameSetup, setSetupInfo, setupColumns } from "./setupTable";
import { projectColumns } from "./shotTable";
import { rememberingTags } from "./suggestions";
import type { Project, Shot } from "./types";
import { colorsFromShots } from "./colors";

const shot = (id: string, extra: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...extra });

/** Scene 1 with shots a, b, c and setups 1-1 and 1-2; scene 2 with shot d and setup 2-1. */
function sample(): Project {
  const project = createProject();
  const kitchen = { ...createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" }), id: "k" };
  kitchen.defaults = { movement: ["Static"], system: ["Sticks"], cameras: [{ name: "A", lenses: ["35mm"] }], audio: ["Boom"], fps: "24" };
  kitchen.setups = [
    { id: "s1", name: "1-1", defaults: {} },
    { id: "s2", name: "1-2", description: "Over Ben", minutes: 40, defaults: { system: ["Dolly"], cameras: [{ name: "A", lenses: ["85mm"] }, { name: "B", lenses: ["50mm"] }], tStop: "T2" } },
  ];
  kitchen.shots = [shot("a", { type: "WS", estimatedMinutes: 10 }), shot("b", { type: "CU", setupId: "s2", estimatedMinutes: 15 }), shot("c", { type: "MS", setupId: "s2" })];
  const porch = { ...createScene({ indicator: "EXT.", location: "PORCH", time: "NIGHT" }), id: "p" };
  porch.setups = [{ id: "s3", name: "2-1", minutes: 30, defaults: {} }];
  porch.shots = [shot("d")];
  project.scenes = [kitchen, porch];
  return project;
}

const values = (project: Project, id: string) => {
  const { scene, shot: found } = findShot(project, id)!;
  return effectiveShot(scene, found);
};
const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
const cell = (project: Project, id: string, column: string) => {
  const { scene, shot: found } = findShot(project, id)!;
  return projectColumns(project).find((c) => c.id === column)!.read(project, scene, found);
};
const write = (project: Project, id: string, column: string, text: string) =>
  projectColumns(project).find((c) => c.id === column)!.write!(project, findShot(project, id)!.shot, text)(project);
const reopen = (project: Project) => readProjectJson(serializeProject(project)).project;

describe("where a shot's values come from", () => {
  it("is the shot, then its setup, then its scene", () => {
    const project = run(sample(), setShotOwn("b", "tStop", "T4"));
    expect(values(project, "b")).toMatchObject({ tStop: "T4", system: ["Dolly"], movement: ["Static"], audio: ["Boom"], fps: "24", location: "KITCHEN" });
    expect(values(project, "a")).toMatchObject({ system: ["Sticks"], cameras: [{ name: "A", lenses: ["35mm"] }] });
    expect(cell(project, "c", "system")).toMatchObject({ text: "Dolly", inherited: true, from: "setup 1-2" });
    expect(cell(project, "c", "movement")).toMatchObject({ text: "Static", inherited: true, from: "the scene" });
  });

  it("shows in captions, with the setup's name", () => {
    const base = sample();
    const fields = base.settings.captions.fields.map((f) => ({ ...f, print: ["shotNumber", "system", "setup"].includes(f.id) }));
    const project = { ...base, settings: { ...base.settings, captions: { ...base.settings.captions, fields } } };
    expect(shotCaption(project, findShot(project, "b")!)).toBe("1B [Dolly] 1-2");
    expect(shotCaption(project, findShot(project, "b")!, { system: ["Gimbal"], setup: "Two" })).toBe("1B [Gimbal] Two");
  });

  it("follows the scene again when a setup's value is emptied", () => {
    const project = run(sample(), setSetupValue("s2", "system", []), setSetupValue("s2", "tStop", ""));
    expect(values(project, "b").system).toEqual(["Sticks"]);
    expect(findSetup(project, "s2")!.setup.defaults).not.toHaveProperty("tStop");
  });

  it("goes back to the scene when the setup is deleted, and keeps the shots", () => {
    const project = run(sample(), deleteSetup("s2"));
    expect(project.scenes[0]!.shots.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(findShot(project, "b")!.shot).not.toHaveProperty("setupId");
    expect(values(project, "b").system).toEqual(["Sticks"]);
  });
});

describe("several cameras in one setup", () => {
  it("gives a shot all of them, or the one it picked", () => {
    const project = run(sample(), pickCamera("b", 1));
    expect(cell(project, "b", "lens").text).toBe("50mm");
    expect(cell(project, "c", "lens").text).toBe("85mm; 50mm");
  });

  it("picks by name in the table, and types other names as the shot's own", () => {
    let project = write(sample(), "b", "camera", "b");
    expect(findShot(project, "b")!.shot).toMatchObject({ setupCamera: 1 });
    expect(findShot(project, "b")!.shot.own).toBeUndefined();
    project = write(project, "b", "camera", "");
    expect(findShot(project, "b")!.shot.setupCamera).toBeUndefined();
    project = write(project, "b", "camera", "C");
    expect(findShot(project, "b")!.shot.own?.cameras?.map((c) => c.name)).toEqual(["C"]);
  });

  it("keeps each pick on its camera when another is taken out", () => {
    const project = run(sample(), pickCamera("b", 1), pickCamera("c", 0), setSetupValue("s2", "cameras", [{ name: "B", lenses: ["50mm"] }]));
    expect(findShot(project, "b")!.shot.setupCamera).toBe(0);
    expect(findShot(project, "c")!.shot.setupCamera).toBeUndefined();
  });

  it("changes only the picked camera from a shot that follows it", () => {
    const project = run(sample(), pickCamera("b", 1), setFollowedCameras("b", [{ name: "B", lenses: ["75mm"] }]));
    expect(findSetup(project, "s2")!.setup.defaults.cameras).toEqual([{ name: "A", lenses: ["85mm"] }, { name: "B", lenses: ["75mm"] }]);
  });
});

describe("the lens of a camera on a plan", () => {
  const cameras = (project: Project, id: string) => findSetup(project, id)!.setup.defaults.cameras;

  it("is that camera's in the setup, and leaves the others alone", () => {
    expect(cameras(run(sample(), setCameraLenses("s2", " b ", false, ["100mm"])), "s2")).toEqual([{ name: "A", lenses: ["85mm"] }, { name: "B", lenses: ["100mm"] }]);
  });

  it("adds a camera the setup doesn't list yet, once", () => {
    expect(cameras(run(sample(), setCameraLenses("s2", "C", false, ["24mm"]), setCameraLenses("s2", "C", false, ["24mm", "28mm"])), "s2")).toHaveLength(3);
    expect(cameras(run(sample(), setCameraLenses("s2", "", false, ["24mm"]), setCameraLenses("s2", "", false, ["28mm"])), "s2")).toHaveLength(3);
  });

  it("keeps the scene's other cameras when the setup had none of its own", () => {
    expect(cameras(run(sample(), setCameraLenses("s1", "B", false, ["24mm"])), "s1")).toEqual([{ name: "A", lenses: ["35mm"] }, { name: "B", lenses: ["24mm"] }]);
  });

  it("belongs to the only camera there is, named or not", () => {
    const unnamed = run(sample(), setSetupValue("s1", "cameras", [{ name: "", lenses: ["35mm"] }]));
    expect(cameras(run(unnamed, setCameraLenses("s1", "A", true, ["50mm"])), "s1")).toEqual([{ name: "", lenses: ["50mm"] }]);
    expect(cameras(run(unnamed, setCameraLenses("s1", "A", false, ["50mm"])), "s1")).toHaveLength(2);
  });
});

describe("linking", () => {
  it("links by name in the shot's own scene, makes missing setups, and unlinks on blank", () => {
    let project = run(sample(), linkShotByName("a", " 1-2 "), linkShotByName("d", "1-2"));
    expect(findShot(project, "a")!.shot.setupId).toBe("s2");
    expect(project.scenes[1]!.setups!.map((s) => s.name)).toEqual(["2-1", "1-2"]);
    expect(findShot(project, "d")!.shot.setupId).not.toBe("s2");
    project = run(project, linkShotByName("a", ""));
    expect(findShot(project, "a")!.shot).not.toHaveProperty("setupId");
  });

  it("never links a shot to another scene's setup", () => {
    const project = run(sample(), linkShots(["a", "d"], "s1"));
    expect(findShot(project, "a")!.shot.setupId).toBe("s1");
    expect(findShot(project, "d")!.shot.setupId).toBeUndefined();
  });

  it("says what changed", () => {
    const before = sample();
    expect(describeLinks(before, run(before, linkShot("a", "s2")))).toBe("1A now uses 85mm + 50mm, Dolly, cameras A + B and T2 from 1-2.");
    expect(describeLinks(before, run(before, linkShot("a", "s1")))).toBeNull();
    expect(describeLinks(before, run(before, setSetupValue("s2", "fps", "48")))).toBeNull();
    expect(describeLinks(before, run(before, linkShot("b", undefined)))).toBe("1B now uses 35mm, Sticks and camera A from scene 1 and no longer uses T2.");
    expect(describeLinks(before, run(before, deleteSetup("s2")))).toBe("1B and 1C now take their values from scene 1.");
  });

  it("gives copied scenes their own setups", () => {
    const project = sample();
    const copy = insertOutline(project, outlineClipOf(project, "scene", ["k"])!, { kind: "scene", id: "k" }).project.scenes[1]!;
    expect(copy.setups!.map((s) => s.name)).toEqual(["1-1", "1-2"]);
    expect(copy.setups!.map((s) => s.id)).not.toContain("s2");
    expect(setupOf(copy, copy.shots[1]!)?.name).toBe("1-2");
  });
});

describe("time", () => {
  it("counts a setup once, in place of its shots' estimates", () => {
    const [kitchen, porch] = sample().scenes;
    expect(sceneMinutes(kitchen!)).toBe(50);
    expect(sceneMinutes(porch!)).toBe(30); // no shots yet
    const project = run(sample(), setSetupInfo("s2", "minutes", undefined));
    expect(sceneMinutes(project.scenes[0]!)).toBe(25);
    expect(shotMinutes([])).toBe(0);
  });
});

describe("the setups table", () => {
  const read = (project: Project, id: string, column: string) => {
    const { scene, setup } = findSetup(project, id)!;
    return setupColumns(project, true).find((c) => c.id === column)!.read(project, scene, setup);
  };
  const put = (project: Project, id: string, column: string, text: string) =>
    setupColumns(project, true).find((c) => c.id === column)!.write!(project, findSetup(project, id)!.setup, text)(project);

  it("shows and edits a setup's values", () => {
    let project = sample();
    expect(read(project, "s2", "shots").text).toBe("1B; 1C");
    expect(read(project, "s2", "lens").text).toBe("85mm; 50mm");
    expect(read(project, "s2", "movement")).toMatchObject({ text: "Static", inherited: true });
    project = put(put(put(project, "s1", "lens", "25mm"), "s1", "minutes", "1h 10m"), "s1", "description", "Master");
    expect(findSetup(project, "s1")!.setup).toMatchObject({ minutes: 70, description: "Master", defaults: { cameras: [{ name: "A", lenses: ["25mm"] }] } });
    // The scene keeps its own lens.
    expect(project.scenes[0]!.defaults.cameras[0]!.lenses).toEqual(["35mm"]);
  });

  it("keeps names apart within a scene", () => {
    const project = sample();
    expect(run(project, renameSetup("s1", "1-2"))).toBe(project);
    expect(run(project, renameSetup("s1", ""))).toBe(project);
    expect(findSetup(run(project, renameSetup("s1", "Master")), "s1")!.setup.name).toBe("Master");
    expect(nextSetupName(project, project.scenes[0]!)).toBe("1-3");
    expect(findSetup(run(project, duplicateSetup("s2", "x")), "x")!.setup).toMatchObject({ name: "1-3", minutes: 40, defaults: { tStop: "T2" } });
  });

  it("orders setups for the shoot without touching the script order", () => {
    let project = run(sample(), moveInShooting("s3", 0));
    const ids = (list: { setup: { id: string } }[]) => list.map((f) => f.setup.id);
    expect(ids(setupsInShooting(project))).toEqual(["s3", "s1", "s2"]);
    expect(ids(setupsInScript(project))).toEqual(["s1", "s2", "s3"]);
    project = put(project, "s2", "place", "1");
    expect(ids(setupsInShooting(project))).toEqual(["s2", "s3", "s1"]);
    // A new setup is on no day, so it comes last. Deleted ones leave the order.
    project = run(project, addSetup("k", { ...createSetup("1-3"), id: "s4" }), deleteSetup("s3"));
    expect(ids(setupsInShooting(project))).toEqual(["s2", "s1", "s4"]);
    expect(run(project, moveInShooting("s4", 2))).toBe(project);
    expect(ids(setupsInShooting(run(project, moveInShooting("s4", 1))))).toEqual(["s2", "s4", "s1"]);
    expect(ids(setupsInScript(run(project, moveInScene("s4", -1))))).toEqual(["s1", "s4", "s2"]);
  });

  it("starts each setup after the ones before it, day by day", () => {
    let project = sample();
    const starts = () => ["s3", "s1", "s2"].map((id) => read(project, id, "start").text);
    expect(starts()).toEqual(["", "", ""]); // on no day
    project = run(project, moveInShooting("s3", 0));
    expect(starts()).toEqual(["8:00 AM", "8:30 AM", "8:30 AM"]); // 1-1 has no time yet
    project = run(project, setSetupInfo("s1", "minutes", 210), setDayValue(project.days![0]!.id, "call", "09:15"));
    expect(starts()).toEqual(["9:15 AM", "9:45 AM", "1:15 PM"]);
    // A date typed in the table makes the day it needs, which starts when the last one does.
    project = put(project, "s2", "date", "2027-01-09");
    expect(starts()).toEqual(["9:15 AM", "9:45 AM", "9:15 AM"]);
  });

  it("adds typed tags to the project's lists", () => {
    const project = rememberingTags(setSetupValue("s1", "lights", ["Aputure 600"]), {})(sample());
    expect(project.settings.suggestions?.lights).toEqual(["Aputure 600"]);
  });
});

describe("saving", () => {
  it("writes version 3 only with setups, and reads back the same", () => {
    const project = run(sample(), pickCamera("b", 1));
    expect(JSON.parse(serializeProject(project)).version).toBe(3);
    const back = reopen(project);
    expect(back.scenes).toEqual(project.scenes.map((scene) => colorsFromShots(scene, project.settings.general.newShotColor)));
    const plain = run(project, deleteSetup("s1"), deleteSetup("s2"), deleteSetup("s3"));
    expect(JSON.parse(serializeProject(plain)).version).toBe(2);
    expect(serializeProject(plain)).not.toMatch(/setups|setupId|setupCamera/);
    expect(JSON.parse(serializeProject(run(project, deleteScene("k"), deleteScene("p")))).version).toBe(2);
  });

  it("turns setup names typed in older projects into setups of each scene", () => {
    const raw = JSON.parse(serializeProject(run(sample(), deleteSetup("s1"), deleteSetup("s2"), deleteSetup("s3"))));
    raw.scenes[0].shots[0].setup = "3";
    raw.scenes[0].shots[1].setup = "4";
    raw.scenes[0].shots[2].setup = "3 ";
    raw.scenes[1].shots[0].setup = "3";
    const { scenes } = readProjectJson(JSON.stringify(raw)).project;
    expect(scenes.map((s) => s.setups!.map((x) => x.name))).toEqual([["3", "4"], ["3"]]);
    expect(scenes[0]!.shots.map((s) => setupOf(scenes[0]!, s)?.name)).toEqual(["3", "4", "3"]);
    expect(scenes[0]!.setups![0]!.id).not.toBe(scenes[1]!.setups![0]!.id);
  });

  it("drops damaged setups and links to ones that are gone", () => {
    const raw = JSON.parse(serializeProject(run(sample(), pickCamera("b", 1))));
    raw.scenes[0].setups[1].defaults.cameras.pop();
    raw.scenes[0].setups.push("nonsense");
    raw.scenes[1].shots[0].setupId = "s1";
    raw.setupOrder = ["gone", "s2", "s2"]; // from an older project
    const { project, notices } = readProjectJson(JSON.stringify(raw));
    expect(notices).toEqual(["Skipped setup 3 of scene 1: it is not a record."]);
    expect(findShot(project, "b")!.shot).not.toHaveProperty("setupCamera");
    expect(findShot(project, "d")!.shot).not.toHaveProperty("setupId");
    expect(project.days).toEqual([{ id: "day-no-date", items: [{ shotId: "b" }, { shotId: "c" }] }]);
  });
});

describe("spreadsheets", () => {
  it("matches setups by name in each scene, makes missing ones, and changes nothing the second time", () => {
    const rows = [
      ["Scene", "Shot", "Lens", "Setup"],
      ["1", "A", "85mm; 50mm", "1-2"],
      ["1", "D", "", "Insert"],
      ["2", "A", "", "2-1"],
    ];
    const mapping = guessMapping(rows[0]!);
    const plan = planImport(sample(), rows, mapping, "update");
    expect(plan.newSetups).toBe(1);
    // The setup already gives this lens, so the shot doesn't store it.
    expect(findShot(plan.project, "a")!.shot).toMatchObject({ setupId: "s2" });
    expect(findShot(plan.project, "a")!.shot.own).toBeUndefined();
    expect(findShot(plan.project, "d")!.shot.setupId).toBe("s3");
    const again = planImport(plan.project, rows, mapping, "update");
    expect(again).toMatchObject({ newSetups: 0, newShots: 0, updatedShots: 0 });
  });

  it("exports the setup's name and the values it gives", () => {
    const rows = buildShotListRows(run(sample(), pickCamera("b", 1)));
    expect(rows[1]).toMatchObject({ Setup: "1-2", Camera: "B", Lens: "50mm", System: "Dolly", "T-stop": "T2" });
  });
});
