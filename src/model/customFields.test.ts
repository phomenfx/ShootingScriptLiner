import { describe, expect, it } from "vitest";
import { buildShotListRows, rowsToCsv, SHOT_LIST_COLUMNS } from "../io/shotListCsv";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { addCustomField, customFields, customNumber, makeCustomField, nameTaken, removeCustomField, setCustomKind, writeCustom } from "./customFields";
import { createProject, createScene, createShot } from "./defaults";
import type { Edit } from "./edits";
import { guessMapping, parseTable, planImport, rememberMapping } from "./shotImport";
import { allColumns, cellValues, filterValues, projectColumns, sortShots, TABLE_COLUMNS, tableRows, type TableFilter } from "./shotTable";
import type { CustomFieldKind, Project, Shot } from "./types";

/** Two scenes: a, b, c in the first and d in the second. */
function sample(shots: Record<string, Partial<Shot>> = {}): Project {
  const project = createProject();
  const make = (id: string): Shot => ({ ...createShot(project), id, ...shots[id] });
  project.scenes = [
    { ...createScene(), id: "s1", shots: ["a", "b", "c"].map(make) },
    { ...createScene(), id: "s2", shots: [make("d")] },
  ];
  return project;
}
const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
const add = (label: string, kind: CustomFieldKind = "text"): Edit => (p) => addCustomField(makeCustomField(customFields(p), label, kind))(p);
const shot = (p: Project, id: string) => p.scenes.flatMap((s) => s.shots).find((s) => s.id === id)!;
const column = (p: Project, id: string) => allColumns(p).find((c) => c.id === id)!;
const text = (p: Project, id: string, col: string) => {
  const scene = p.scenes.find((s) => s.shots.some((x) => x.id === id))!;
  return column(p, col).read(p, scene, shot(p, id)).text;
};

describe("custom columns", () => {
  it("keep their names apart from the app's columns and each other", () => {
    for (const name of [...TABLE_COLUMNS.map((c) => c.label), ...SHOT_LIST_COLUMNS]) expect(nameTaken([], name), name).toBe(true);
    const p = run(sample(), add("Head"), add("head"), add("Lens"));
    expect(customFields(p).map((f) => f.label)).toEqual(["Head", "head 2", "Lens 2"]);
    expect(new Set(customFields(p).map((f) => f.id)).size).toBe(3);
  });

  it("hold text, numbers, checkboxes and choices without losing what doesn't fit", () => {
    let p = run(sample(), add("Head"), add("Crew", "number"), add("Permit", "checkbox"), add("Unit", "choice"));
    p = run(p, writeCustom("a", "custom:head", " Sachtler "), writeCustom("a", "custom:crew", "about 5"), writeCustom("a", "custom:permit", "x"), writeCustom("b", "custom:permit", "asked"));
    expect([text(p, "a", "custom:head"), text(p, "a", "custom:crew"), text(p, "a", "custom:permit"), text(p, "b", "custom:permit")]).toEqual(["Sachtler", "about 5", "Yes", "asked"]);
    p = run(p, writeCustom("a", "custom:permit", "no"), writeCustom("a", "custom:unit", "Second"), writeCustom("b", "custom:unit", "second"));
    expect(shot(p, "a").custom).not.toHaveProperty("custom:permit");
    expect(text(p, "b", "custom:unit")).toBe("Second");
    expect(customFields(p)[3]!.choices).toEqual(["Second"]);
    expect(writeCustom("a", "custom:unit", "Second")(p)).toBe(p);
    expect([customNumber("1,200"), customNumber("-2.5"), customNumber("2nd")]).toEqual([1200, -2.5, undefined]);
  });

  it("can change kind and be deleted with their values", () => {
    let p = run(sample(), add("Head"), writeCustom("a", "custom:head", "Sachtler"), setCustomKind("custom:head", "choice"));
    expect(customFields(p)[0]!.choices).toEqual(["Sachtler"]);
    p = removeCustomField("custom:head")(p);
    expect(customFields(p)).toEqual([]);
    expect(shot(p, "a").custom).toBeUndefined();
  });

  it("save and open again, turned off ones included", () => {
    const p = run(sample(), add("Head"), add("Unit", "choice"), writeCustom("a", "custom:unit", "Second"));
    p.settings.fieldsOff = ["subject", "custom:unit"];
    const opened = readProjectJson(serializeProject(p)).project;
    expect(opened.settings.customFields).toEqual(p.settings.customFields);
    expect(opened.settings.fieldsOff).toEqual(["subject", "custom:unit"]);
    expect(shot(opened, "a").custom).toEqual({ "custom:unit": "Second" });
    expect(projectColumns(opened).map((c) => c.id)).toContain("custom:head");
    expect(projectColumns(opened).map((c) => c.id)).not.toContain("custom:unit");
  });
});

describe("importing columns the app doesn't have", () => {
  const sheet = ["Scene\tShot\tHead\tCrew\tPermit\tUnit\tNotes", "1\tA\tSachtler 20\t4\tYes\tMain\tone", "1\tB\tOConnor\t12\tNo\tMain\t", "1\tC\tRonford\t\t\tSecond\t"].join("\n");
  const imported = (project: Project, source: string) => {
    const rows = parseTable(source);
    const s = project.settings;
    return planImport(project, rows, guessMapping(rows[0]!, s.importMapping, s.fieldsOff, s.customFields), "update");
  };

  it("makes them columns that suit their values, and they come back out", () => {
    const plan = imported(createProject(), sheet);
    expect(plan.newColumns.map((f) => [f.label, f.kind])).toEqual([["Head", "text"], ["Crew", "number"], ["Permit", "checkbox"], ["Unit", "choice"]]);
    expect(plan.newColumns[3]!.choices).toEqual(["Main", "Second"]);
    expect(plan.skippedColumns).toEqual([]);
    const out = parseTable(rowsToCsv(buildShotListRows(plan.project), plan.project));
    const cells = (head: string) => out.slice(1).map((row) => row[out[0]!.indexOf(head)]);
    expect([cells("Head"), cells("Crew"), cells("Permit"), cells("Unit")]).toEqual([["Sachtler 20", "OConnor", "Ronford"], ["4", "12", ""], ["Yes", "", ""], ["Main", "Main", "Second"]]);
  });

  it("uses the same columns the next time", () => {
    const { project } = imported(createProject(), sheet);
    for (const source of [sheet, rowsToCsv(buildShotListRows(project), project)]) {
      const again = imported(project, source);
      expect([again.newColumns, again.updatedShots, again.newShots]).toEqual([[], 0, 0]);
    }
  });

  it("remembers a header kept from going to one of the app's columns", () => {
    const rows = parseTable("Scene\tShot\tType\n1\tA\tDolly day");
    const plan = planImport(createProject(), rows, ["scene", "shot", "new"], "update");
    expect(plan.newColumns[0]!.label).toBe("Type 2");
    const custom = plan.project.settings.customFields;
    const saved = rememberMapping({}, rows[0]!, plan.mapping, [], custom);
    expect(guessMapping(rows[0]!, saved, [], custom)[2]).toBe("custom:type-2");
    // Once that column is deleted, the header goes back to the best match.
    expect(guessMapping(rows[0]!, saved)[2]).toBe("type");
  });

  it("remembers not importing one, and skips a repeated header", () => {
    const saved = rememberMapping({}, ["Head"], ["skip"]);
    expect(guessMapping(["Head"], saved)).toEqual(["skip"]);
    expect(guessMapping(["Head", "head", ""])).toEqual(["new", "skip", "skip"]);
  });
});

describe("sorting", () => {
  const order = (p: Project, id: string, down = false) =>
    sortShots(p, p.scenes.flatMap((scene) => scene.shots.map((s) => ({ scene, shot: s }))), column(p, id), down).map((i) => i.shot.id).join("");
  const lens = (...lenses: string[]) => ({ own: { cameras: [{ name: "A", lenses }] } });

  it("goes by number inside text, with blanks last both ways", () => {
    const p = sample({ a: lens("100mm"), b: lens("35mm"), d: lens("50mm") });
    expect([order(p, "lens"), order(p, "lens", true)]).toEqual(["bdac", "adbc"]);
    const stops = sample({ a: { own: { tStop: "T2.8" } }, b: { own: { tStop: "T1.4" } }, c: { own: { tStop: "T1.25" } }, d: { own: { tStop: "T16" } } });
    expect(order(stops, "tStop")).toBe("cbad");
  });

  it("goes by list order, time and shot order, and keeps ties in place", () => {
    const p = sample({ a: { status: "cut", estimatedMinutes: 90 }, b: { status: "planned", estimatedMinutes: 100 }, c: { status: "cut", estimatedMinutes: 5 }, d: { status: "planned" } });
    expect([order(p, "status"), order(p, "estimatedMinutes"), order(p, "shot"), order(p, "shot", true)]).toEqual(["bdac", "cabd", "abcd", "dcba"]);
  });

  it("puts a number column's numbers before its text", () => {
    const p = run(sample(), add("Crew", "number"), writeCustom("a", "custom:crew", "some"), writeCustom("b", "custom:crew", "12"), writeCustom("c", "custom:crew", "4"));
    expect([order(p, "custom:crew"), order(p, "custom:crew", true)]).toEqual(["cbad", "abcd"]);
  });
});

describe("filtering by any column", () => {
  const p = sample({
    a: { own: { grip: ["Flag", "C-stand"], cameras: [{ name: "A", lenses: ["35mm", "85mm"] }] } },
    b: { own: { grip: ["Flag"], cameras: [{ name: "A", lenses: ["85mm"] }] } },
    c: { own: { cameras: [{ name: "B", lenses: ["50mm"] }] } },
  });
  const shown = (...filters: TableFilter[]) => tableRows(p, "", filters, []).flatMap((r) => r.shots.map((s) => s.id)).join("");
  const only = (field: string, value: string): TableFilter => ({ field, not: false, value });
  const hide = (field: string, value: string): TableFilter => ({ field, not: true, value });

  it("takes each lens and tag on its own", () => {
    expect(cellValues(column(p, "lens"), p, p.scenes[0]!, shot(p, "a"))).toEqual(["35mm", "85mm"]);
    expect(filterValues(p, column(p, "lens"))).toEqual(["35mm", "50mm", "85mm", ""]);
    expect([shown(only("lens", "85mm")), shown(hide("lens", "85mm")), shown(only("lens", ""))]).toEqual(["ab", "cd", "d"]);
  });

  it("adds up values of one column and narrows across columns", () => {
    expect(shown(only("lens", "35mm"), only("lens", "50mm"))).toBe("ac");
    expect(shown(only("lens", "85mm"), hide("lens", "35mm"))).toBe("b");
    expect(shown(only("camera", "a"), only("grip", "c-stand"))).toBe("a");
  });

  it("offers every status, and nothing for an empty column", () => {
    expect(filterValues(p, column(p, "status")).length).toBeGreaterThan(2);
    expect(filterValues(p, column(p, "stunts"))).toEqual([]);
  });
});
