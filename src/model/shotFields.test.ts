import { describe, expect, it } from "vitest";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { buildShotListRows, rowsToCsv } from "../io/shotListCsv";
import { captionFieldText, effectiveShot, shotCaption } from "./captions";
import { createProject, createScene, createShot } from "./defaults";
import { findShot } from "./edits";
import { CAPTION_FIELDS } from "./registry";
import { EXTRA_FIELDS, FIELD_GROUPS } from "./shotFields";
import { guessMapping, importFields, parseTable, planImport, rememberMapping, turnedOffHeaders } from "./shotImport";
import { projectColumns, TABLE_COLUMNS } from "./shotTable";
import type { Project } from "./types";
import { colorsFromShots } from "./colors";

function sample(): Project {
  const project = createProject();
  const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
  scene.defaults = { ...scene.defaults, tStop: "T2.8", wardrobe: ["Apron", "Hat"], cameras: [{ name: "A", lenses: ["35mm"] }] };
  scene.shots = [
    { ...createShot(project), id: "a", type: "WS", subject: "Room", focus: "Rack to door", vfx: ["Clean-up"], specialEffects: ["Haze", "Rain"] },
    { ...createShot(project), id: "b", type: "CU", subject: "Alice", own: { tStop: "T2" } },
  ];
  project.scenes = [scene];
  return project;
}
const cell = (project: Project, shotId: string, column: string) => {
  const found = findShot(project, shotId)!;
  return TABLE_COLUMNS.find((c) => c.id === column)!.read(project, found.scene, found.shot);
};

describe("the added shot fields", () => {
  it("lists every table column but Shot and Revision in Settings, once", () => {
    const listed = FIELD_GROUPS.flatMap((g) => g.ids);
    expect([...listed].sort()).toEqual(TABLE_COLUMNS.map((c) => c.id).filter((id) => id !== "shot" && id !== "revision").sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("follows the scene until a shot has its own", () => {
    const project = sample();
    expect(cell(project, "a", "tStop")).toEqual({ text: "T2.8", inherited: true, from: "the scene" });
    expect(cell(project, "b", "tStop")).toEqual({ text: "T2", inherited: false });
    expect(cell(project, "a", "focus").text).toBe("Rack to door");
    expect(cell(project, "a", "location").text).toBe("KITCHEN");
    expect(effectiveShot(project.scenes[0]!, project.scenes[0]!.shots[1]!).wardrobe).toEqual(["Apron", "Hat"]);
    expect(cell(project, "a", "wardrobe")).toEqual({ text: "Apron; Hat", inherited: true, from: "the scene", chips: ["Apron", "Hat"] });
    expect(cell(project, "a", "specialEffects").chips).toEqual(["Haze", "Rain"]);
    expect(captionFieldText(project, findShot(project, "a")!, "specialEffects")).toBe("Haze, Rain");
  });

  it("can be edited in the table for every field", () => {
    for (const f of EXTRA_FIELDS) {
      const project = sample();
      const found = findShot(project, "b")!;
      const next = TABLE_COLUMNS.find((c) => c.id === f.id)!.write!(project, found.shot, "New")(project);
      expect(cell(next, "b", f.id).text).toBe("New");
      expect(captionFieldText(next, findShot(next, "b")!, f.id)).toBe("New");
      expect(CAPTION_FIELDS.some((c) => c.id === f.id)).toBe(true);
    }
  });

  it("survives saving and opening", () => {
    const project = sample();
    project.settings.fieldsOff = ["lut", "vfx"];
    const read = readProjectJson(serializeProject(project)).project;
    expect(read.scenes).toEqual(project.scenes.map((scene) => colorsFromShots(scene, project.settings.general.newShotColor)));
    expect(read.settings.fieldsOff).toEqual(["lut", "vfx"]);
  });

  it("turns department notes kept as plain text into tags", () => {
    const raw = JSON.parse(JSON.stringify(sample()));
    raw.scenes[0].defaults.lighting = "Key; Soft";
    raw.scenes[0].shots[0].stunts = "Fall";
    const scene = readProjectJson(JSON.stringify(raw)).project.scenes[0]!;
    expect(scene.defaults.lighting).toEqual(["Key", "Soft"]);
    expect(scene.shots[0]!.stunts).toEqual(["Fall"]);
  });

  it("goes out to CSV and comes back", () => {
    const project = sample();
    const csv = rowsToCsv(buildShotListRows(project), project);
    const rows = parseTable(csv);
    const next = planImport(createProject(), rows, guessMapping(rows[0]!), "update").project;
    for (const f of EXTRA_FIELDS) expect(captionFieldText(next, { scene: next.scenes[0]!, shot: next.scenes[0]!.shots[0]!, sceneIndex: 0, shotIndex: 0 }, f.id)).toBe(captionFieldText(project, findShot(project, "a")!, f.id));
    const again = planImport(project, rows, guessMapping(rows[0]!), "update");
    expect(again).toMatchObject({ updatedShots: 0, unchangedShots: 2, newShots: 0 });
  });

  it("reads the columns of a camera department's sheet", () => {
    expect(guessMapping(["T-Stop", "ND", "ISO", "Shutter Angle", "WB", "Lighting", "VFX", "Costume", "HMU", "Stunts", "SFX", "Dialog", "Room tone", "Playback", "Foley", "Sound notes", "Lights", "Grip", "LUT", "Focus"])).toEqual([
      "tStop", "filter", "iso", "shutter", "whiteBalance", "lighting", "vfx", "wardrobe", "hairMakeup", "stunts", "specialEffects", "dialogue", "wildSound", "music", "soundEffects", "soundNotes", "lights", "grip", "lut", "focus",
    ]);
  });
});

describe("turning fields off", () => {
  const off = (...ids: string[]) => {
    const project = sample();
    project.settings.fieldsOff = ids;
    return project;
  };

  it("leaves the table, the CSV and captions, and keeps the values", () => {
    const project = off("subject", "tStop", "lens");
    const ids = projectColumns(project).map((c) => c.id);
    expect(ids).toContain("shot");
    expect(ids.some((id) => ["subject", "tStop", "lens"].includes(id))).toBe(false);
    expect(shotCaption(sample(), findShot(sample(), "a")!)).toBe("1A-WS Room");
    expect(shotCaption(project, findShot(project, "a")!)).toBe("1A-WS");
    const header = parseTable(rowsToCsv(buildShotListRows(project), project))[0]!;
    expect(header).not.toContain("Subject");
    expect(header).toContain("Location");
    expect(project.scenes[0]!.shots[0]!.subject).toBe("Room");
  });

  it("always writes the scene heading to the CSV", () => {
    const project = off("indicator", "location", "time");
    expect(parseTable(rowsToCsv(buildShotListRows(project), project))[0]).toEqual(expect.arrayContaining(["INT/EXT", "Location", "Time of day"]));
  });

  it("isn't offered on import, but a remembered choice comes back", () => {
    const o = ["tStop"];
    expect(guessMapping(["Scene", "T-stop"], {}, o)).toEqual(["scene", "skip"]);
    expect(turnedOffHeaders(["Scene", "T-stop"], {}, o)).toEqual(["T-stop"]);
    expect(importFields(o).some((f) => f.id === "tStop")).toBe(false);
    // Nothing is remembered just because the field was off.
    expect(rememberMapping({}, ["T-stop"], ["skip"], o)).toEqual({});
    expect(rememberMapping({ exposure: "tStop" }, ["Exposure"], ["skip"], o)).toEqual({ exposure: "tStop" });
  });

  it("still imports headings when a shot's own place is off", () => {
    expect(guessMapping(["Location"], {}, ["location"])).toEqual(["location"]);
  });

  it("doesn't remember where a gear column went beside a system column", () => {
    expect(rememberMapping({}, ["Gear", "Support"], guessMapping(["Gear", "Support"]))).toEqual({});
  });
});
