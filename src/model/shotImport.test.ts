import { describe, expect, it } from "vitest";
import { buildShotListRows, rowsToCsv } from "../io/shotListCsv";
import { createProject, createScene, createShot } from "./defaults";
import { shotNumber } from "./numbering";
import { guessMapping, matchHeader, parseTable, planImport, type ImportField } from "./shotImport";
import type { Project } from "./types";

const plan = (project: Project, text: string, mode: "update" | "add" = "update") => {
  const rows = parseTable(text);
  const mapping: ImportField[] = rows[0]!.map(matchHeader);
  return planImport(project, rows, mapping, mode);
};

describe("matching columns", () => {
  it("knows common header names and skips the rest", () => {
    expect(["Scene #", "Type", "Talent", "Day Scheduled", "Lens", "Whatever"].map(matchHeader)).toEqual(["scene", "type", "cast", "date", "lens", "new"]);
  });
});

describe("importing rows", () => {
  it("joins rows to scenes by number, fills a blank scene cell from above, and makes missing scenes", () => {
    const text = "Scene,Shot,Size,Subject,Status,Priority\n2,A,WS,Kitchen,done,high\n,B,CU,Alice,,low\n";
    const result = plan(createProject(), text);
    expect(result).toMatchObject({ newScenes: 2, newShots: 2, updatedShots: 0 });
    const shots = result.project.scenes[1]!.shots;
    expect(shots.map((s) => [s.type, s.subject, s.status, s.priority])).toEqual([
      ["WS", "Kitchen", "shot", "must"],
      ["CU", "Alice", "planned", "low"],
    ]);
  });

  it("updates shots with the same scene and shot ID, adds the rest, and never deletes", () => {
    const project = createProject();
    const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
    scene.shots = [{ ...createShot(project), type: "WS", subject: "Old" }, { ...createShot(project), type: "MS" }];
    project.scenes = [scene];
    const result = plan(project, "Scene\tShot\tSubject\n1\t1A\tNew\n1\t1C\tAdded\n");
    expect(result).toMatchObject({ updatedShots: 1, newShots: 1, newScenes: 0 });
    expect(result.project.scenes[0]!.shots.map((s) => s.subject)).toEqual(["New", undefined, "Added"]);
    expect(plan(project, "Scene\tShot\tSubject\n1\t1A\tNew\n", "add").project.scenes[0]!.shots).toHaveLength(3);
  });

  it("keeps a value inherited when it matches the scene", () => {
    const project = createProject();
    const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
    scene.defaults.audio = ["Boom"];
    project.scenes = [scene];
    const shot = plan(project, "Scene,Shot,Audio,Location\n1,A,Boom,PANTRY\n").project.scenes[0]!.shots[0]!;
    expect(shot.own?.audio).toBeUndefined();
    expect(shot.own?.location).toBe("PANTRY");
  });

  it("reads back its own CSV export", () => {
    const project = createProject();
    const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
    scene.shots = [
      { ...createShot(project), type: "WS", subject: "Kitchen", cast: ["Alice", "Ben"], estimatedMinutes: 20, status: "shot" },
      { ...createShot(project), type: "CU", subject: "Alice", own: { cameras: [{ name: "A", lenses: ["85mm"] }] } },
    ];
    project.scenes = [scene, createScene({ indicator: "EXT.", location: "STREET", time: "NIGHT" })];
    const csv = rowsToCsv(buildShotListRows(project));
    const result = plan(createProject(), csv);
    expect(result.project.scenes.map((s) => s.heading.location)).toEqual(["KITCHEN", "STREET"]);
    const shots = result.project.scenes[0]!.shots;
    expect(shots.map((s) => [s.type, s.subject, s.cast, s.estimatedMinutes, s.status])).toEqual([
      ["WS", "Kitchen", ["Alice", "Ben"], 20, "shot"],
      ["CU", "Alice", undefined, undefined, "planned"],
    ]);
    expect(shots[1]!.own?.cameras).toEqual([{ name: "A", lenses: ["85mm"] }]);
  });
});

/** Every shot's full number, with its subject. */
const ids = (project: Project) =>
  project.scenes.flatMap((scene, i) => scene.shots.map((shot, j) => `${shotNumber(project, i, j)} ${shot.subject ?? ""}`.trim()));
const sceneNames = (project: Project) => project.scenes.map((s) => [s.number, s.heading.location]);

describe("shot and scene numbers from the file", () => {
  const sheet = [
    "Scene,Shot,Subject,Location",
    "3,3A,Wide,KITCHEN",
    "3,3B,Alice,KITCHEN",
    "3,3D,Ben,KITCHEN",
    "5,5A,Street,STREET",
    "5A,5AA,Alley,ALLEY",
    "5A,5AB,Cat,ALLEY",
    "6,6A,Roof,ROOF",
  ].join("\n");

  it("keeps skipped letters and lettered scenes", () => {
    const { project } = plan(createProject(), sheet);
    expect(ids(project)).toEqual(["3A Wide", "3B Alice", "3D Ben", "5A Street", "5AA Alley", "5AB Cat", "6A Roof"]);
    expect(project.scenes).toHaveLength(7);
    // Only what the count can't work out by itself is typed in.
    expect(project.scenes[2]!.shots.map((s) => s.number)).toEqual([undefined, undefined, "D"]);
    expect(sceneNames(project).slice(4)).toEqual([[undefined, "STREET"], ["5A", "ALLEY"], [undefined, "ROOF"]]);
  });

  it("changes nothing when the same file is imported again", () => {
    const once = plan(createProject(), sheet).project;
    const again = plan(once, sheet);
    expect(again).toMatchObject({ newScenes: 0, newShots: 0, updatedShots: 0, unchangedShots: 7 });
    expect(again.project.scenes).toEqual(once.scenes);
  });

  it("puts new scenes and shots in number order without moving the others' numbers", () => {
    const project = plan(createProject(), "Scene,Shot,Subject\n1,A,a\n1,B,b\n1,D,d\n2,A,x\n3,A,y\n").project;
    const next = plan(project, "Scene,Shot,Subject\n1,C,c\n2A,A,new\nA3,A,before\n").project;
    expect(ids(next)).toEqual(["1A a", "1B b", "1C c", "1D d", "2A x", "2AA new", "A3A before", "3A y"]);
  });

  it("reads scene numbers written out, with a heading, or as spreadsheet decimals", () => {
    const next = plan(createProject(), "Scene,Shot\nScene 1,A\nSc. 1A,A\n2A. INT. KITCHEN - DAY,A\n3.0,A\n03,B\n2nd Street,A\n").project;
    expect(next.scenes.map((s, i) => shotNumber(next, i, 0))).toEqual(["1A", "1AA", "2AA", "3A", "4A"]);
    expect(next.scenes[2]!.heading).toMatchObject({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
    expect(next.scenes[3]!.shots).toHaveLength(2);
    expect(next.scenes[4]!.heading.location).toBe("2nd Street");
  });

  it("reads 1, 2, 3 and 3.4 in the project's own style", () => {
    const text = "Scene,Shot,Subject\n3,1,a\n3,3.2,b\n3,3-4,d\n3,Shot 5,e\n";
    expect(ids(plan(createProject(), text).project)).toEqual(["3A a", "3B b", "3D d", "3E e"]);
    const numbers = createProject();
    numbers.settings.general.shotIdStyle = "decimal";
    expect(ids(plan(numbers, text).project)).toEqual(["3.1 a", "3.2 b", "3.4 d", "3.5 e"]);
    expect(ids(plan(numbers, "Scene,Shot,Subject\n3,3A,a\n3,3D,d\n").project)).toEqual(["3.1 a", "3.4 d"]);
  });

  it("takes the scene from the shot ID when there is no scene column", () => {
    expect(ids(plan(createProject(), "Shot,Subject\n1A,a\n1B,b\n2A,c\n").project)).toEqual(["1A a", "1B b", "2A c"]);
  });

  it("never folds a row without a shot number into another one", () => {
    const { project, newShots } = plan(createProject(), "Scene,Shot,Subject\n1,A,a\n1,,insert\n1,B,b\n");
    expect(newShots).toBe(3);
    expect(ids(project)).toEqual(["1A a", "1B b", "1C insert"]);
  });

  it("says when rows repeat a shot ID", () => {
    expect(plan(createProject(), "Scene,Shot,Subject\n1,A,a\n1,A,b\n")).toMatchObject({ newShots: 1, repeatedRows: 1 });
  });

  it("adds every row in add mode, keeping free numbers", () => {
    const project = plan(createProject(), "Scene,Shot,Subject\n1,A,a\n").project;
    expect(ids(plan(project, "Scene,Shot,Subject\n1,A,again\n1,F,f\n", "add").project)).toEqual(["1A a", "1B again", "1F f"]);
  });

  it("changes a shot back to the scene's value", () => {
    const project = createProject();
    const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
    scene.defaults.audio = ["Boom"];
    scene.shots = [{ ...createShot(project), own: { audio: ["Lav"], location: "PANTRY" } }];
    project.scenes = [scene];
    const shot = plan(project, "Scene,Shot,Audio,Location\n1,A,Boom,KITCHEN\n").project.scenes[0]!.shots[0]!;
    expect(shot.own).toMatchObject({ audio: ["Boom"], location: "KITCHEN" });
  });

  it("changes nothing when the app's own CSV is imported back", () => {
    const project = plan(createProject(), sheet).project;
    project.scenes = project.scenes.map((s, i) => (i === 0 ? { ...s, defaults: { ...s.defaults, audio: ["Boom"], movement: ["Static"] } } : s));
    const again = plan(project, rowsToCsv(buildShotListRows(project)));
    expect(again).toMatchObject({ newScenes: 0, newShots: 0, updatedShots: 0 });
    expect(again.project.scenes).toEqual(project.scenes);
  });

  it("sends equipment to System unless the file has a system column", () => {
    expect(guessMapping(["Shot", "Equipment"])).toEqual(["shot", "system"]);
    expect(guessMapping(["Gear", "Support"])).toEqual(["new", "system"]);
  });
});

describe("days", () => {
  it("are made for the dates in the file, and nothing changes the second time", () => {
    const rows = [
      ["Scene", "Shot", "Scheduled date"],
      ["1", "A", "2026-03-03"],
      ["1", "B", "2026-03-02"],
      ["1", "C", ""],
      ["1", "D", "Day 3"],
    ];
    const mapping = guessMapping(rows[0]!);
    const plan = planImport(createProject(), rows, mapping, "update");
    const [a, b, , d] = plan.project.scenes[0]!.shots.map((shot) => shot.id);
    expect(plan.project.days!.map((day) => [day.date, day.items])).toEqual([["2026-03-02", [{ shotId: b }]], ["2026-03-03", [{ shotId: a }]], [undefined, [{ shotId: d }]]]);
    expect(planImport(plan.project, rows, mapping, "update")).toMatchObject({ updatedShots: 0, unchangedShots: 4, newShots: 0 });
    // Only the day differs: that still counts as a change.
    const moved = planImport(plan.project, [rows[0]!, ["1", "A", "2026-03-02"]], mapping, "update");
    expect(moved).toMatchObject({ updatedShots: 1 });
    expect(moved.project.days![0]!.items).toEqual([{ shotId: b }, { shotId: a }]);
  });
});
