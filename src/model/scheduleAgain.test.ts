/* What is on the schedule more than once, such as a shot that needs a pickup. */
import { beforeEach, describe, expect, it } from "vitest";
import { readProjectJson } from "../io/readProject";
import { serializeProject } from "../io/writeProject";
import { replaceProject, useProjectStore } from "../stores/projectStore";
import { createProject, createScene } from "./defaults";
import { deleteShot, findShot, type Edit } from "./edits";
import { gearList } from "./gearList";
import { addBefore, addToDay, dayPlans, daysText, deleteDay, everyTime, itemId, putOnDay, sendOnlyTo, sendToTyped, takeOffDays, targetOf, whichDays } from "./schedule";
import { linkShot } from "./setups";
import { groupByDay, tableRows } from "./shotTable";
import { addUnplanned, dayOn, nextToFilm, openDay } from "./takes";
import type { Project, Shot } from "./types";

const shot = (id: string, setupId?: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...(setupId ? { setupId } : {}), ...more });

/** Scene k: a and b in x, c alone, and y with no shots. Day one has a b c y, day two d. */
function sample(): Project {
  const project = createProject();
  project.scenes = [
    { ...createScene(), id: "k", setups: [{ id: "x", name: "1-1", defaults: { system: ["Dolly"] } }, { id: "y", name: "1-2", defaults: {} }], shots: [shot("a", "x"), shot("b", "x"), shot("c")] },
    { ...createScene(), id: "p", shots: [shot("d")] },
  ];
  project.days = [
    { id: "one", date: "2026-03-02", items: ["a", "b", "c"].map((shotId) => ({ shotId })).concat([{ setupId: "y" } as never]) },
    { id: "two", date: "2026-03-04", items: [{ shotId: "d" }] },
  ];
  return project;
}

const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
/** What is on each day, with a mark on what goes by an id of its own. */
const shown = (project: Project) => project.days!.map((day) => day.items.map((item) => targetOf(item) + (itemId(item) === targetOf(item) ? "" : "'")).join(" "));
const rows = (project: Project, day: number) => dayPlans(project)[day]!.rows.map((row) => row.shots.map((one) => one.id).join(" "));

describe("adding something again", () => {
  it("keeps it where it is, and gives the new one an id of its own", () => {
    const project = run(sample(), addToDay(["a", "b"], "two"));
    expect(shown(project)).toEqual(["a b c y", "d a' b'"]);
    expect(rows(project, 1)).toEqual(["d", "a b"]);
    expect(whichDays(project, ["a", "b"])).toBe("Days 1, 2");
  });

  it("goes before a row, even its own, as a row of its own", () => {
    const project = run(sample(), addBefore(["a", "b"], "a"));
    expect(shown(project)[0]).toBe("a' b' a b c y");
    expect(rows(project, 0)).toEqual(["a b", "a b", "c", ""]);
  });

  it("only puts there what is on no day", () => {
    expect(shown(run(sample(), takeOffDays(["b"]), addToDay(["a", "b"], "two")))).toEqual(["a c y", "d a' b"]);
  });
});

describe("one of two", () => {
  const twice = () => run(sample(), addToDay(["a"], "two"));
  const again = (project: Project) => everyTime(project, ["a"])[1]!;

  it("moves and leaves alone", () => {
    const project = twice();
    expect(shown(run(project, putOnDay([again(project)], "two", "d")))).toEqual(["a b c y", "a' d"]);
    expect(shown(run(project, takeOffDays([again(project)])))).toEqual(["a b c y", "d"]);
  });

  it("goes by the shot once the first is gone", () => {
    expect(shown(run(twice(), takeOffDays(["a"])))).toEqual(["b c y", "d a"]);
    expect(shown(run(twice(), deleteDay("one")))).toEqual(["d a"]);
  });

  it("is gone when the shot is put on one day, or on none", () => {
    expect(shown(run(twice(), sendOnlyTo(["a"], "two")))).toEqual(["b c y", "d a"]);
    expect(shown(run(twice(), sendOnlyTo(["a"], undefined)))).toEqual(["b c y", "d"]);
  });

  it("shows on both days in the shot list, which can be typed back", () => {
    const project = twice();
    expect(daysText(project, "a")).toBe("2026-03-02; 2026-03-04");
    expect(shown(run(sample(), sendToTyped(["a"], ["2026-03-02", "2026-03-04"])))).toEqual(["a b c y", "d a'"]);
    const days = (every: boolean) => groupByDay(project, tableRows(project, "", [], []), every).map((group) => group.items.map(({ shot: one }) => one.id).join(" "));
    expect([days(false), days(true)]).toEqual([["a b c", "d"], ["a b c", "d a"]]);
  });

  it("needs its gear both days", () => {
    const project = twice();
    expect(gearList(project).filter(({ items }) => items.some((item) => item.name === "Dolly")).map(({ day }) => day?.id)).toEqual(["one", "two"]);
  });
});

describe("edits to the scenes", () => {
  const apply = (edit: Edit) => useProjectStore.getState().apply(edit);
  const now = () => shown(useProjectStore.getState().project);
  beforeEach(() => replaceProject(run(sample(), addToDay(["a", "b", "y"], "two"))));

  it("take a deleted shot off every day", () => {
    apply(deleteShot("a"));
    expect(now()).toEqual(["b c y", "d b' y'"]);
  });

  it("put the shots of a setup in both of its places", () => {
    apply(linkShot("c", "y"));
    expect(now()).toEqual(["a b c", "d a' b' c'"]);
  });

  it("leave a setup in both places when its last shot goes", () => {
    apply(deleteShot("a"));
    apply(deleteShot("b"));
    expect(now()).toEqual(["x c y", "d x' y'"]);
  });
});

describe("in the project file", () => {
  it("comes back as it was", () => {
    const project = run(sample(), addToDay(["a", "b", "y"], "two"));
    expect(readProjectJson(serializeProject(project)).project.days).toEqual(project.days);
  });

  it("is dropped without an id of its own, and the first goes by the shot", () => {
    const project = sample();
    project.days![1]!.items.push({ shotId: "a" });
    expect(shown(readProjectJson(serializeProject(project)).project)).toEqual(["a b c y", "d"]);
    project.days![0]!.items[0] = { shotId: "c", id: "own" };
    project.days![0]!.items.splice(2, 1);
    expect(shown(readProjectJson(serializeProject(project)).project)).toEqual(["c b y", "d a"]);
  });
});

describe("on set", () => {
  it("is up on the day asked for, or else its last", () => {
    const project = run(sample(), addToDay(["a"], "two"));
    expect([dayOn(project, "a", "one"), dayOn(project, "a")]).toEqual(["one", "two"]);
    expect(nextToFilm(project, "a", "one")!.id).toBe("b");
    expect(nextToFilm(project, "a", "two")!.id).toBe("d");
  });

  it("opens on the later day once the rest of the first is filmed", () => {
    const project = run(sample(), addToDay(["a"], "two"));
    const [scene] = project.scenes;
    for (const one of scene!.shots) one.status = one.id === "a" ? "pickup" : "shot";
    expect(openDay(project)).toBe("two");
  });

  it("puts a shot nobody planned on the day that is open", () => {
    const project = run(sample(), addToDay(["c"], "two"));
    expect(shown(run(project, addUnplanned(shot("new"), findShot(project, "c")!, "two")))[1]).toBe("d c' new");
  });
});
