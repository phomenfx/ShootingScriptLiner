import { beforeEach, describe, expect, it } from "vitest";
import { replaceProject, undoProject, useProjectStore } from "../stores/projectStore";
import { createProject, createScene, createShot } from "./defaults";
import { addShot, deleteScene, deleteShot, moveShot, setName, updateShot, type Edit } from "./edits";
import {
  addBlock,
  addDay,
  addLunch,
  createBlock,
  dayPlans,
  daysOf,
  deleteDay,
  hasLunch,
  isBefore,
  itemId,
  moveDay,
  moveRow,
  nextDay,
  placeOf,
  putOnDay,
  rowOf,
  sceneItems,
  sendToDay,
  setDayValue,
  setupItems,
  shareOut,
  shotRows,
  shotTimes,
  takeOffDays,
  takePlaceOf,
  updateBlock,
  whichDays,
} from "./schedule";
import { addSetup, createSetup, deleteSetup, linkShot, linkShots, linkToNewSetup } from "./setups";
import type { Project, Shot } from "./types";

const shot = (id: string, setupId?: string, estimatedMinutes?: number): Shot => ({
  id, color: "#000000", visible: true, status: "planned", priority: "nice", ...(setupId ? { setupId } : {}), ...(estimatedMinutes ? { estimatedMinutes } : {}),
});

/** Scene k: a and b in x (40 min), c alone (10 min), y with no shots (20 min). Scene p: d. Day one has a b c, day two y. */
function sample(): Project {
  const project = createProject();
  project.scenes = [
    { ...createScene(), id: "k", setups: [{ id: "x", name: "1-1", minutes: 40, defaults: {} }, { id: "y", name: "1-2", minutes: 20, defaults: {} }], shots: [shot("a", "x", 30), shot("b", "x", 10), shot("c", undefined, 10)] },
    { ...createScene(), id: "p", shots: [shot("d")] },
  ];
  project.days = [
    { id: "one", date: "2026-03-02", call: "07:30", items: [{ shotId: "a" }, { shotId: "b" }, { shotId: "c" }] },
    { id: "two", date: "2026-03-04", items: [{ setupId: "y" }] },
  ];
  return project;
}

const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
const shown = (project: Project) => (project.days ?? []).map((day) => [day.date ?? "", day.items.map(itemId).join(" ")]);
const rows = (project: Project, day = 0) => dayPlans(project)[day]!.rows.map((row) => [row.items.map(itemId).join(" "), row.start, row.minutes]);

describe("days", () => {
  it("are added after the last one, starting when it does", () => {
    const project = sample();
    const day = nextDay(run(project, setDayValue("two", "call", "09:00")));
    expect(day).toMatchObject({ date: "2026-03-05", call: "09:00", items: [] });
    expect(shown(run(project, addDay(day))).at(-1)).toEqual(["2026-03-05", ""]);
    expect(nextDay(createProject())).toEqual({ id: expect.any(String), items: [] });
  });

  it("stay in date order, with no date last", () => {
    const project = run(sample(), setDayValue("one", "date", "2026-03-09"));
    expect(project.days!.map((day) => day.id)).toEqual(["two", "one"]);
    expect(run(project, setDayValue("two", "date", "")).days!.map((day) => day.id)).toEqual(["one", "two"]);
    expect(run(project, setDayValue("two", "date", "2026-03-04"))).toBe(project);
  });

  it("trade dates when one is moved, and keep the rest of what they have", () => {
    const project = run(sample(), addDay({ id: "three", items: [] }), moveDay("three", 0));
    expect(project.days!.map((day) => [day.id, day.date])).toEqual([["three", "2026-03-02"], ["one", "2026-03-04"], ["two", undefined]]);
    expect(project.days![1]!.call).toBe("07:30");
    expect(run(project, moveDay("two", 9))).toBe(project);
  });

  it("leave their shots in the project when they are removed", () => {
    const project = run(sample(), addBlock("one", createBlock("Lunch")), deleteDay("one"));
    expect(shown(project)).toEqual([["2026-03-04", "y"]]);
    expect(project.scenes).toHaveLength(2);
    expect(run(project, deleteDay("two"))).not.toHaveProperty("days");
  });
});

describe("items", () => {
  it("are on one day at most", () => {
    const project = run(sample(), putOnDay(["b", "d"], "two", "y"));
    expect(shown(project)).toEqual([["2026-03-02", "a c"], ["2026-03-04", "b d y"]]);
    expect(daysOf(project, setupItems(project.scenes[0]!, project.scenes[0]!.setups![0]!)).map((day) => day.id)).toEqual(["one", "two"]);
    expect(run(project, putOnDay(["b", "d"], "two", "y"))).toBe(project);
    expect(run(project, putOnDay(["b"], "two", "b"))).toBe(project);
    expect(run(project, putOnDay(["b"], "gone"))).toBe(project);
  });

  it("change nothing else when they are taken off", () => {
    const project = sample();
    const next = run(project, takeOffDays(["b", "y"]));
    expect(shown(next)).toEqual([["2026-03-02", "a c"], ["2026-03-04", ""]]);
    expect(next.scenes).toBe(project.scenes);
    expect(run(next, takeOffDays(["b"]))).toBe(next);
  });

  it("join the rest of their setup when they are sent to a day", () => {
    const project = run(sample(), takeOffDays(["b"]), sendToDay(["b", "d"], "one"));
    expect(shown(project)[0]).toEqual(["2026-03-02", "a b c d"]);
    expect(shown(run(project, sendToDay(["b"], undefined)))[0]).toEqual(["2026-03-02", "a c d"]);
  });

  it("take the place of a row, after it when they come from earlier that day", () => {
    expect(shown(run(sample(), takePlaceOf(["a", "b"], "c")))[0]).toEqual(["2026-03-02", "c a b"]);
    expect(shown(run(sample(), takePlaceOf(["c"], "a")))[0]).toEqual(["2026-03-02", "c a b"]);
    expect(shown(run(sample(), takePlaceOf(["d"], "c")))[0]).toEqual(["2026-03-02", "a b d c"]);
    expect(shown(run(sample(), takePlaceOf(["y"], "a")))).toEqual([["2026-03-02", "y a b c"], ["2026-03-04", ""]]);
    const project = sample();
    expect(run(project, takePlaceOf(["a", "b"], "a"))).toBe(project);
    expect([isBefore(project, "a", "c"), isBefore(project, "c", "a"), isBefore(project, "a", "y"), isBefore(project, "d", "a")]).toEqual([true, false, false, false]);
  });

  it("take the place of one shot, also inside a setup", () => {
    expect(shown(run(sample(), takePlaceOf(["b"], "shot:a")))[0]).toEqual(["2026-03-02", "b a c"]);
    expect(shown(run(sample(), takePlaceOf(["a"], "shot:b")))[0]).toEqual(["2026-03-02", "b a c"]);
    expect(shown(run(sample(), takePlaceOf(["d"], "shot:b")))[0]).toEqual(["2026-03-02", "a d b c"]);
    const project = sample();
    expect(run(project, takePlaceOf(["b"], "shot:b"))).toBe(project);
  });

  it("move within their setup and no further", () => {
    expect(shown(run(sample(), moveRow("shot:a", 1)))[0]).toEqual(["2026-03-02", "b a c"]);
    expect(shown(run(sample(), moveRow("shot:b", -1)))[0]).toEqual(["2026-03-02", "b a c"]);
    const project = sample();
    expect(run(project, moveRow("shot:b", 1))).toBe(project);
    expect(run(project, moveRow("shot:a", -1))).toBe(project);
  });

  it("stand for a scene with its setups whole", () => {
    const [scene] = sample().scenes;
    expect(sceneItems({ ...scene!, shots: [shot("a", "x"), shot("c"), shot("b", "x")] })).toEqual(["a", "b", "c", "y"]);
  });

  it("say which days they are on", () => {
    const project = run(sample(), putOnDay(["b"], "two"));
    expect(whichDays(project, ["a"])).toBe("Day 1");
    expect(whichDays(project, ["a", "b"])).toBe("Days 1, 2");
    expect(whichDays(project, ["a", "d"])).toBe("Day 1, 1 left");
    expect(whichDays(project, ["d"])).toBe("No day");
  });

  it("move a step at a time, setups as a whole", () => {
    const project = run(sample(), moveRow("c", -1));
    expect(shown(project)[0]).toEqual(["2026-03-02", "c a b"]);
    expect(run(project, moveRow("c", -1))).toBe(project);
    expect(shown(run(project, moveRow("b", -1)))[0]).toEqual(["2026-03-02", "a b c"]);
    expect(shown(run(project, moveRow("c", 1)))[0]).toEqual(["2026-03-02", "a b c"]);
  });
});

describe("times", () => {
  it("run on from the call, setups counted once", () => {
    const project = run(sample(), addBlock("one", { id: "lunch", reason: "Lunch", minutes: 45 }, "c"));
    expect(rows(project)).toEqual([["a b", 450, 40], ["lunch", 490, 45], ["c", 535, 10]]);
    expect(dayPlans(project)[0]).toMatchObject({ end: 545, shooting: 50 });
    expect(rows(project, 1)).toEqual([["y", 480, 20]]);
    expect(rows(run(project, updateBlock("lunch", (block) => ({ ...block, minutes: 60 }))))[2]![1]).toBe(550);
  });

  it("are shared between the parts of a setup by their estimates", () => {
    const project = run(sample(), putOnDay(["b"], "two"));
    expect(rows(project)[0]).toEqual(["a", 450, 30]);
    expect(rows(project, 1)[1]).toEqual(["b", 500, 10]);
    expect(dayPlans(project)[1]!.rows.map((row) => row.part)).toEqual([false, true]);
  });

  it("are shared evenly when no shot has one, and always add up", () => {
    const scene = { ...createScene(), shots: [shot("a", "x"), shot("b", "x"), shot("c", "x")] };
    const setup = { id: "x", name: "1", minutes: 40, defaults: {} };
    scene.setups = [setup];
    expect([...shotTimes(scene, setup).values()]).toEqual([13, 14, 13]);
  });
});

describe("the schedule after an edit", () => {
  beforeEach(() => replaceProject(sample()));
  const apply = (...edits: Edit[]) => {
    for (const edit of edits) useProjectStore.getState().apply(edit);
    return useProjectStore.getState().project;
  };

  it("lets go of what was deleted, and undo brings it back", () => {
    expect(shown(apply(deleteShot("b")))[0]![1]).toBe("a c");
    // The last shot of a setup leaves the setup in its place.
    expect(shown(apply(deleteShot("a")))[0]![1]).toBe("x c");
    expect(shown(apply(deleteSetup("x"), deleteSetup("y")))).toEqual([["2026-03-02", "c"], ["2026-03-04", ""]]);
    undoProject();
    expect(shown(useProjectStore.getState().project)[0]![1]).toBe("a b c");
    expect(shown(apply(deleteScene("k")))).toEqual([["2026-03-02", ""], ["2026-03-04", ""]]);
  });

  it("puts new shots of a setup with the setup, and leaves others off", () => {
    const project = apply(addShot("k", { ...createShot(createProject()), id: "e", setupId: "x" }), addShot("k", { ...createShot(createProject()), id: "f" }));
    expect(shown(project)[0]![1]).toBe("a b e c");
    expect(placeOf(project, "f")).toBeUndefined();
  });

  it("follows a shot that changes setup", () => {
    expect(shown(apply(linkShot("c", "y")))).toEqual([["2026-03-02", "a b"], ["2026-03-04", "c"]]);
    expect(shown(apply(linkShots(["a", "b"], "y")))).toEqual([["2026-03-02", "x"], ["2026-03-04", "c a b"]]);
    // Taken out of its setup it stays where it is.
    expect(shown(apply(linkShot("a", undefined)))[1]![1]).toBe("c a b");
    // A new setup is where its shots are.
    expect(shown(apply(linkToNewSetup("k", ["a", "b"], { ...createSetup("1-9"), id: "z" })))[1]![1]).toBe("c a b");
  });

  it("keeps a shot's day when it goes to another scene", () => {
    expect(shown(apply(moveShot("b", "p", 0)))[0]![1]).toBe("a b c");
  });

  it("gives a scene's place to its first shots or setups", () => {
    replaceProject({ ...sample(), scenes: [{ ...createScene(), id: "k" }], days: [{ id: "one", items: [{ sceneId: "k" }] }] });
    expect(sceneItems(useProjectStore.getState().project.scenes[0]!)).toEqual(["k"]);
    expect(shown(apply(addSetup("k", { ...createSetup("1-1"), id: "x" })))).toEqual([["", "x"]]);
    expect(shown(apply(addShot("k", shot("a", "x"))))).toEqual([["", "a"]]);
  });

  it("keeps a setup in its scene's row when its last shot goes", () => {
    replaceProject(putOnDay(["a", "b", "c"], "one", undefined, true)(sample()));
    const inScene = (project: Project) => dayPlans(project)[0]!.parts.map((part) => (part.rows ?? [part]).map((row) => row.id).join(" "));
    expect(inScene(apply(deleteShot("a"), deleteShot("b")))).toEqual(["x c"]);
  });

  it("stays as it is for anything else", () => {
    const { days } = useProjectStore.getState().project;
    expect(apply(setName("Other"), updateShot("a", (one) => ({ ...one, notes: "Quiet" }))).days).toBe(days);
  });
});

describe("rows of a day", () => {
  it("have a row for each shot of a setup, one after another", () => {
    const project = sample();
    expect(shotRows(rowOf(project, "a")!).map(({ items, start, minutes }) => [items.map(itemId).join(), start, minutes])).toEqual([["a", 450, 30], ["b", 480, 10]]);
    expect(shotRows(rowOf(project, "c")!)).toEqual([]);
  });

  /** What a day shows, with the rows in a scene's row after it. */
  const parts = (project: Project) => dayPlans(project)[0]!.parts.map((part) => (part.rows ? `${part.scene!.id}(${part.rows.map((row) => row.block?.reason ?? row.id).join(" ")})` : (part.block?.reason ?? part.id))).join(" ");
  const scene = (ids: string[], before?: string) => putOnDay(ids, "one", before, true);
  /** Scene k put on the day as one. */
  const whole = () => run(sample(), scene(["a", "b", "c"]));
  const day = () => run(whole(), addBlock("one", createBlock("Lunch"), "c"), addBlock("one", createBlock("Move")), scene(["d"]));

  it("are in a row of their scene only when it was put there as one, and has more than one", () => {
    expect(parts(sample())).toBe("a c");
    expect(parts(whole())).toBe("k(a c)");
    expect(parts(day())).toBe("k(a Lunch c) Move d");
    expect(parts(run(day(), putOnDay(["d"], "one", "c")))).toBe("a Lunch d c Move");
    const row = dayPlans(day())[0]!.parts[0]!;
    expect([row.items.map(itemId).join(" "), row.minutes, row.start]).toEqual(["a b c", 50, 450]);
    expect(rowOf(day(), row.id)).toMatchObject({ id: "scene:a" });
    expect(parts(run(sample(), sendToDay(["a", "b", "c", "y"], "one", true)))).toBe("k(a c y)");
  });

  it("join their scene when they land right in it, and leave it when they are taken out", () => {
    expect(parts(run(whole(), putOnDay(["y"], "one", "c")))).toBe("k(a y c)");
    expect(parts(run(whole(), putOnDay(["y"], "one")))).toBe("k(a c y)");
    expect(parts(run(whole(), addBlock("one", createBlock("Lunch")), putOnDay(["y"], "one")))).toBe("k(a c) Lunch y");
    expect(parts(run(whole(), moveRow("c", -1)))).toBe("k(c a)");
    // A time block between them doesn't part them.
    expect(parts(run(whole(), addBlock("one", createBlock("Lunch")), moveRow("c", 1)))).toBe("k(a Lunch c)");
    const out = run(whole(), scene(["d"]), putOnDay(["y"], "one", "c"), putOnDay(["c"], "one"));
    expect(parts(out)).toBe("k(a y) d c");
    expect(out.days![0]!.items.at(-1)).toEqual({ shotId: "c" });
  });

  it("change nothing when they are put where they are, but for a scene that has no row yet", () => {
    const [loose, joined] = [sample(), whole()];
    expect(run(loose, putOnDay(["c"], "one"))).toBe(loose);
    expect(run(joined, putOnDay(["c"], "one"))).toBe(joined);
    expect(run(joined, scene(["a", "b", "c"]))).toBe(joined);
    expect(parts(run(loose, scene(["a", "b", "c"], "a")))).toBe("k(a c)");
  });

  it("move with their scene, which leaves time blocks where they are", () => {
    expect(parts(run(day(), moveRow("scene:a", 1)))).toBe("Lunch Move k(a c) d");
    expect(parts(run(day(), moveRow("d", -1), moveRow("d", -1)))).toBe("d k(a Lunch c) Move");
    const same = day();
    expect(run(same, moveRow("d", 1))).toBe(same);
  });

  it("go past what is next to their scene from the end of it, and back in", () => {
    const project = run(whole(), scene(["d"], "a"));
    expect(parts(project)).toBe("d k(a c)");
    expect(parts(run(project, moveRow("d", 1)))).toBe("k(a c) d");
    expect(parts(run(project, moveRow("a", -1)))).toBe("a d c");
    expect(parts(run(project, moveRow("a", -1), moveRow("a", 1)))).toBe("d k(a c)");
  });

  it("take what is dropped on them before their scene, or after it", () => {
    const project = run(whole(), scene(["d"]));
    expect(parts(run(project, takePlaceOf(["d"], "scene:a")))).toBe("d k(a c)");
    expect(parts(run(project, takePlaceOf(["a", "b"], "d")))).toBe("c d a");
    expect(parts(run(project, takePlaceOf(["a", "b"], "d", false)))).toBe("k(c a) d");
  });

  it("share minutes out whole, evenly when nothing has a time", () => {
    expect(shareOut(50, [30, 10, 10])).toEqual([30, 10, 10]);
    expect(shareOut(10, [0, 0, 0])).toEqual([3, 4, 3]);
  });
});

describe("a project's usual times", () => {
  it("start new days, which otherwise start like the day before", () => {
    const p = createProject();
    p.days = [{ id: "one", call: "06:00", items: [] }];
    expect(nextDay(p).call).toBe("06:00");
    p.settings.days = { call: "07:30" };
    expect(nextDay(p).call).toBe("07:30");
    expect(nextDay({ ...p, days: undefined }).call).toBe("07:30");
  });

  it("put lunch before what would start at lunchtime, once", () => {
    const p = createProject();
    const block = (id: string, minutes: number) => ({ id, reason: id, minutes });
    p.days = [{ id: "one", call: "08:00", items: [block("a", 240), block("b", 60), block("c", 60)] }];
    const names = (project: Project) => project.days![0]!.items.map((item) => ("reason" in item ? item.reason : ""));
    expect(hasLunch(p.days[0]!)).toBe(false);
    // b starts at noon, before 12:30.
    const usual = addLunch("one")(p);
    expect(names(usual)).toEqual(["a", "b", "Lunch", "c"]);
    expect(hasLunch(usual.days![0]!)).toBe(true);
    p.settings.days = { lunchAt: "12:00", lunchMinutes: 45 };
    const own = addLunch("one")(p);
    expect(names(own)).toEqual(["a", "Lunch", "b", "c"]);
    expect(own.days![0]!.items[1]).toMatchObject({ minutes: 45 });
    p.settings.days = { lunchAt: "18:00" };
    expect(names(addLunch("one")(p))).toEqual(["a", "b", "c", "Lunch"]);
  });
});
