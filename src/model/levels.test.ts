import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import { ALL_LEVELS, cleanLevels, levelsText, usedLevels, type Level } from "./levels";
import { createBlock, dayPlans, dayTree, itemId, moveRow, putOnDay, rowOf, type DayRow } from "./schedule";
import type { Project, Shot } from "./types";

const shot = (id: string, setupId?: string): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", estimatedMinutes: 10, ...(setupId ? { setupId } : {}) });

/** Scene k: a and b in x, c alone, d in y. Scene p: e. */
function sample(): Project {
  const project = createProject();
  project.scenes = [
    { ...createScene(), id: "k", setups: [{ id: "x", name: "1-1", defaults: {} }, { id: "y", name: "1-2", defaults: {} }], shots: [shot("a", "x"), shot("b", "x"), shot("c"), shot("d", "y")] },
    { ...createScene(), id: "p", shots: [shot("e")] },
  ];
  project.days = [{ id: "one", items: [{ shotId: "a" }, { shotId: "b" }, { shotId: "c" }, { ...createBlock("Lunch"), id: "lunch" }, { shotId: "d" }, { shotId: "e" }] }];
  return project;
}

const names = (rows: DayRow[]): unknown[] => rows.map((row) => (row.rows && !row.closed ? names(row.rows) : row.items.map(itemId).join(" ")));
const tree = (project: Project, ...levels: Level[]) => dayTree(dayPlans(project)[0]!, levels);
const order = (project: Project) => project.days![0]!.items.map(itemId).join(" ");

describe("what a list shows", () => {
  it("is saved in order, and is never nothing", () => {
    expect(cleanLevels(["shots", "scenes", "x"])).toEqual(["scenes", "shots"]);
    expect(cleanLevels([])).toEqual(ALL_LEVELS);
    expect(cleanLevels(undefined)).toEqual(ALL_LEVELS);
    expect(usedLevels(["setups"], false)).toEqual(["shots"]);
  });

  it("is named by what is in it", () => {
    expect(levelsText(ALL_LEVELS, true)).toBe("All");
    expect(levelsText(["scenes", "shots"], true)).toBe("Scenes, shots");
    expect(levelsText(["scenes", "shots"], false)).toBe("All");
    expect(levelsText(["setups"], true)).toBe("Setups");
  });
});

describe("a day with some levels listed", () => {
  it("has everything on it in some row", () => {
    const project = sample();
    expect(tree(project, ...ALL_LEVELS)).toBe(dayPlans(project)[0]!.parts);
    expect(names(tree(project, "setups"))).toEqual(["a b", "c", "lunch", "d", "e"]);
    expect(names(tree(project, "shots"))).toEqual(["a", "b", "c", "lunch", "d", "e"]);
    expect(names(tree(project, "scenes"))).toEqual(["a b c", "lunch", "d", "e"]);
  });

  it("keeps start times and minutes", () => {
    const at = (rows: DayRow[]) => rows.map((row) => [row.start, row.minutes]);
    const project = sample();
    const [first] = at(tree(project, "scenes"));
    expect(first![1]).toBe(30);
    expect(at(tree(project, "shots")).slice(0, 3).map(([start]) => start! - first![0]!)).toEqual([0, 10, 20]);
  });

  it("has every scene as a folder when setups or shots are left out", () => {
    const project = sample();
    expect(names(tree(project, "scenes", "shots"))).toEqual([["a", "b", "c"], "lunch", ["d"], ["e"]]);
    expect(names(tree(project, "scenes", "setups"))).toEqual([["a b", "c"], "lunch", ["d"], ["e"]]);
    expect(dayPlans(project)[0]!.rows.some((row) => row.inScene)).toBe(false);
  });

  it("finds each of its rows again by its id", () => {
    const project = putOnDay(["a", "b"], "one", undefined, true)(sample());
    for (const levels of [["scenes"], ["setups"], ["shots"], ["scenes", "shots"]] as Level[][]) {
      for (const row of tree(project, ...levels)) expect(rowOf(project, row.id)?.items.map(itemId)).toEqual(row.items.map(itemId));
    }
  });
});

describe("moving a row a step", () => {
  it("goes past what is listed next to it", () => {
    const project = sample();
    const step = (by: -1 | 1, at: number, ...levels: Level[]) => {
      const rows = tree(project, ...levels);
      return order(moveRow(rows[at]!.id, by, rows)(project));
    };
    expect(step(1, 1, "shots")).toBe("a c b lunch d e");
    expect(step(-1, 2, "shots")).toBe("a c b lunch d e");
    expect(step(1, 0, "setups")).toBe("c a b lunch d e");
    expect(step(1, 0, "scenes", "shots")).toBe("lunch a b c d e");
    expect(step(1, 0, "scenes")).toBe("lunch a b c d e");
    expect(step(-1, 3, "scenes")).toBe("a b c lunch e d");
    expect(step(-1, 0, "shots")).toBe("a b c lunch d e");
  });
});
