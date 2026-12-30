import { describe, expect, it } from "vitest";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { createProject, createScene, createShot } from "./defaults";
import { deleteShot, findShot, updateShot, type Edit } from "./edits";
import { insertOutline, outlineClipOf } from "./outlineClipboard";
import { deleteDay, putOnDay } from "./schedule";
import { addTake, addUnplanned, deleteTake, filmedValue, firstOn, formatLength, looseTakes, nextInCount, nextSound, nextTake, nextToFilm, openDay, parseLength, plannedValue, ratingLabel, ratingNamed, setOnSet, setRows, setTake, takeCounts, takesOf } from "./takes";
import type { Project, Shot } from "./types";

const TODAY = "2026-05-05";
const shot = (id: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...more });

/** Scene 1 has a and b in setup 1-1, filmed with camera A at 35mm, and c alone. Lunch is between them. Shot d of scene 2 is on no day. */
function sample(): Project {
  const project = createProject();
  project.scenes = [
    {
      ...createScene(),
      id: "k",
      setups: [{ id: "x", name: "1-1", description: "Master", defaults: { cameras: [{ name: "A", lenses: ["35mm"] }], tStop: "T2.8" } }],
      shots: [shot("a", { setupId: "x", type: "WS", subject: "Anna" }), shot("b", { setupId: "x" }), shot("c", { type: "CU" })],
    },
    { ...createScene(), id: "p", shots: [shot("d")] },
  ];
  project.days = [
    { id: "one", date: "2026-03-02", items: [{ shotId: "a" }, { shotId: "b" }, { id: "lunch", reason: "Lunch", minutes: 30 }, { shotId: "c" }] },
    { id: "two", items: [] },
  ];
  return project;
}

const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
const shoot =
  (shotId: string, dayId: string | undefined = "one"): Edit =>
  (project) =>
    addTake(nextTake(project, findShot(project, shotId)!, dayId, TODAY))(project);
const last = (project: Project) => project.takes!.at(-1)!;
const roll: Edit = (project) => setTake(last(project).id, { cameras: [{ ...last(project).cameras[0]!, roll: "A003", clip: "C009" }], soundRoll: "S01", soundFile: "T100" })(project);

describe("what a shot is filmed with", () => {
  it("is as planned until something is typed on set, and the plan stays", () => {
    const project = run(sample(), setOnSet("a", "tStop", "T4"), setOnSet("a", "cameras", [{ name: "A", lenses: ["50mm"] }]));
    const found = findShot(project, "a")!;
    expect([filmedValue(found, "tStop"), plannedValue(found, "tStop")]).toEqual(["T4", "T2.8"]);
    expect(filmedValue(found, "subject")).toBe("Anna");
    expect(project.scenes[0]!.setups).toEqual(sample().scenes[0]!.setups);
    expect(filmedValue(findShot(project, "b")!, "tStop")).toBe("T2.8");
  });

  it("can be blank, and follows the plan again when let go", () => {
    const blank = run(sample(), setOnSet("a", "tStop", ""));
    expect(filmedValue(findShot(blank, "a")!, "tStop")).toBe("");
    expect(run(blank, setOnSet("a", "tStop", undefined))).toEqual(sample());
  });

  it("doesn't go along with a copy of the shot", () => {
    const project = run(sample(), setOnSet("a", "tStop", "T4"));
    const copied = insertOutline(project, outlineClipOf(project, "shot", ["a"])!, null);
    expect(findShot(copied.project, copied.ids[0])!.shot.onSet).toBeUndefined();
  });
});

describe("takes", () => {
  it("copy the shot as it is then, and stay so", () => {
    const project = run(sample(), shoot("a"), setOnSet("a", "tStop", "T4"), shoot("a"));
    const [one, two] = takesOf(project, "a");
    expect(one).toMatchObject({ name: "1A", scene: "1", number: 1, dayId: "one", date: "2026-03-02", cameras: [{ name: "A", lenses: ["35mm"] }], values: { type: "WS", subject: "Anna", tStop: "T2.8" } });
    expect([two!.number, two!.values.tStop]).toEqual([2, "T4"]);
    expect(takeCounts(project).get("a")).toBe(2);
  });

  it("go on with the rolls, and count the clips and sound files on", () => {
    const project = run(sample(), shoot("a"), roll, shoot("a"), shoot("c"));
    expect(project.takes!.slice(1).map((take) => [take.cameras[0]!.roll, take.cameras[0]!.clip, take.soundRoll, take.soundFile])).toEqual([
      ["A003", "C010", "S01", "T101"],
      ["A003", "C011", "S01", "T102"],
    ]);
  });

  it("have no sound when the shot is MOS", () => {
    const project = run(sample(), shoot("a"), roll, setOnSet("c", "sync", "mos"), shoot("c"));
    expect(last(project).soundRoll).toBeUndefined();
    expect(last(project).soundFile).toBeUndefined();
  });

  it("have today's date when their day has none, and can be on no day", () => {
    const project = run(sample(), shoot("a", "two"), (p) => addTake(nextTake(p, findShot(p, "d")!, undefined, TODAY))(p));
    expect(project.takes!.map((take) => [take.dayId, take.date])).toEqual([["two", TODAY], [undefined, TODAY]]);
  });

  it("change by one value, and leave out what is emptied", () => {
    const project = run(sample(), shoot("a"));
    const { id } = last(project);
    const rated = run(project, setTake(id, { rating: "best", note: "Plane", issues: ["Focus"], seconds: 77 }));
    expect(last(rated)).toMatchObject({ rating: "best", note: "Plane", issues: ["Focus"], seconds: 77 });
    expect(run(rated, setTake(id, { rating: undefined, note: "", issues: [], seconds: undefined }))).toEqual(project);
    expect(run(project, deleteTake(id))).toEqual(sample());
  });

  it("number on from the highest", () => {
    const project = run(sample(), shoot("a"), (p) => setTake(last(p).id, { number: 5 })(p), shoot("a"));
    expect(last(project).number).toBe(6);
  });

  it("stay when their shot or day is deleted", () => {
    const project = run(sample(), shoot("a"), deleteShot("a"));
    expect(looseTakes(project, "one").map((take) => take.name)).toEqual(["1A"]);
    expect(looseTakes(run(project, deleteDay("one")), undefined).map((take) => take.date)).toEqual(["2026-03-02"]);
  });

  it("of sound have no shot", () => {
    const project = run(sample(), shoot("a"), roll, (p) => addTake(nextSound(p, "1", "one", TODAY))(p));
    expect(looseTakes(project, "one")).toMatchObject([{ name: "Room tone", scene: "1", soundRoll: "S01", soundFile: "T101", cameras: [] }]);
    expect(looseTakes(project, "two")).toEqual([]);
  });
});

describe("counting names and lengths", () => {
  it("counts the number at the end", () => {
    expect(["C007", "T99", "12", "A003C007_x", "", undefined].map(nextInCount)).toEqual(["C008", "T100", "13", undefined, undefined, undefined]);
  });

  it("reads and says lengths", () => {
    expect(["1:17", "77", "1m 17s", "1:02:03", "45s", "2m", " 0 "].map(parseLength)).toEqual([77, 77, 77, 3723, 45, 120, 0]);
    expect(["", "soon", "1:75", "-3"].map(parseLength)).toEqual([undefined, undefined, undefined, undefined]);
    expect([5, 77, 3723, undefined].map(formatLength)).toEqual(["0:05", "1:17", "1:02:03", ""]);
  });
});

describe("a day on set", () => {
  const names = (project: Project, dayId: string | undefined) => setRows(project, dayId).map((row) => `${row.kind} ${row.name}`);

  it("lists setups with their shots, loose shots and time blocks in order", () => {
    expect(names(sample(), "one")).toEqual(["setup 1-1", "shot 1A", "shot 1B", "block Lunch", "shot 1C"]);
    expect(names(sample(), undefined)).toEqual(["shot 2A"]);
    expect(setRows(sample(), "one").map((row) => row.start)).toEqual([480, undefined, undefined, 480, 510]);
  });

  it("opens where something is left to film", () => {
    const done = (id: string) => updateShot(id, (one) => ({ ...one, status: "shot" }));
    expect(openDay(sample())).toBe("one");
    expect(firstOn(run(sample(), done("a")), "one")!.id).toBe("b");
    expect(nextToFilm(run(sample(), done("b")), "a")!.id).toBe("c");
    expect(nextToFilm(sample(), "c")!.id).toBe("a");
    expect(nextToFilm(run(sample(), done("a"), done("b")), "c")).toBeUndefined();
    const later = run(sample(), putOnDay(["d"], "two"), done("a"), done("b"), done("c"));
    expect(openDay(later)).toBe("two");
    expect(openDay({ ...sample(), days: undefined })).toBeUndefined();
  });

  it("takes in a shot nobody planned, next in the same setup", () => {
    const project = run(sample(), (p) => addUnplanned({ ...createShot(p), id: "new" }, findShot(p, "a")!)(p));
    expect(names(project, "one")).toEqual(["setup 1-1", "shot 1A", "shot 1D", "shot 1B", "block Lunch", "shot 1C"]);
  });

  it("takes what is typed for that shot on set as its plan, and leaves planned ones alone", () => {
    const added = run(sample(), (p) => addUnplanned({ ...createShot(p), id: "new" }, findShot(p, "a")!)(p));
    const project = run(added, setOnSet("new", "type", "Insert"), setOnSet("new", "cast", ["Ruth"]), setOnSet("new", "tStop", "T4"), setOnSet("new", "continuity", "Cup left"), setOnSet("a", "type", "CU"));
    const { shot } = findShot(project, "new")!;
    expect(shot).toMatchObject({ type: "Insert", cast: ["Ruth"], own: { tStop: "T4" }, onSet: { continuity: "Cup left" } });
    expect(findShot(project, "a")!.shot).toMatchObject({ onSet: { type: "CU" } });
    const cleared = findShot(run(project, setOnSet("new", "type", undefined), setOnSet("new", "tStop", undefined)), "new")!.shot;
    expect([cleared.type, cleared.own]).toEqual([undefined, undefined]);
    expect(findShot(readProjectJson(serializeProject(project)).project, "new")!.shot).toEqual(shot);
  });
});

describe("in the project file", () => {
  it("come back as they were, with what isn't known", () => {
    const project = run(sample(), setOnSet("a", "continuity", "Cup in the left hand"), setOnSet("a", "cameras", []), shoot("a"), roll);
    project.takes![0] = { ...last(project), circled: 1 } as never;
    const read = readProjectJson(serializeProject(project));
    expect(read.notices).toEqual([]);
    expect(read.project.takes).toEqual(project.takes);
    expect(findShot(read.project, "a")!.shot.onSet).toEqual({ continuity: "Cup in the left hand", cameras: [] });
  });

  it("repairs what is damaged", () => {
    const raw = { ...sample(), version: 4, takes: [{ id: "t", name: 4, number: "x", rating: "best", cameras: "none", values: [] }, { name: "no id" }, { id: "t" }] };
    const read = readProjectJson(JSON.stringify(raw));
    expect(read.project.takes).toEqual([{ id: "t", name: "", rating: "best", cameras: [], values: {} }]);
    expect(read.notices).toHaveLength(2);
  });

  it("keeps the older version for a project with nothing recorded", () => {
    const { days: _d, ...plain } = sample();
    expect(JSON.parse(serializeProject(plain)).version).toBe(3);
    expect(JSON.parse(serializeProject(run(plain, setOnSet("a", "tStop", "T4")))).version).toBe(4);
  });
});

describe("the project's own rating words", () => {
  it("show, and are understood when typed", () => {
    const p = createProject();
    p.settings.days = { ratings: { best: "Circle" } };
    expect(ratingLabel(p, "best")).toBe("Circle");
    expect(ratingLabel(p, "good")).toBe("Good");
    expect(ratingLabel(p, undefined)).toBe("");
    expect(ratingNamed(p, "circle ")).toBe("best");
    // The app's own word still works, as in a pasted table.
    expect(ratingNamed(p, "Best")).toBe("best");
  });
});
