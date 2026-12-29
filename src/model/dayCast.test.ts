import { describe, expect, it } from "vitest";
import { addCast, castTimes, dayCast, removeCast, setCastCall, setCastIn } from "./dayCast";
import { createProject, createScene } from "./defaults";
import { dayPlans, shotRows } from "./schedule";
import type { Project, ShootDay, Shot } from "./types";

const shot = (id: string, cast: string[], extra: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", cast, estimatedMinutes: 30, ...extra });

/** One day from 8:00: a (Ana), lunch, b and c in a setup (Ben, then Ana), d (Cleo, cut). */
function project(day: Partial<ShootDay> = {}): Project {
  const shots = [shot("a", ["Ana"]), shot("b", ["Ben"], { setupId: "s" }), shot("c", ["ana "], { setupId: "s" }), shot("d", ["Cleo"], { status: "cut" })];
  const scene = { ...createScene(), setups: [{ id: "s", name: "1-1", defaults: {} }], shots };
  const items = [{ shotId: "a" }, { id: "lunch", reason: "Lunch", minutes: 60 }, { shotId: "b" }, { shotId: "c" }, { shotId: "d" }];
  return { ...createProject(), scenes: [scene], days: [{ id: "day", items, ...day }] };
}
const plan = (p: Project) => dayPlans(p)[0]!;
const names = (p: Project) => dayCast(plan(p)).map((one) => one.name);
const times = (p: Project, timed = true) => {
  const does = castTimes(plan(p), dayCast(plan(p)), timed);
  return plan(p).rows.map(does);
};

describe("a day's cast", () => {
  it("is who is in its shots that aren't cut, once each, called when the day starts", () => {
    expect(dayCast(plan(project({ call: "07:30" })))).toEqual([
      { name: "Ana", call: "07:30", own: false },
      { name: "Ben", call: "07:30", own: false },
    ]);
  });

  it("takes a call time of their own, and lets it go again", () => {
    const own = setCastCall("day", "Ben", "09:30")(project());
    expect(dayCast(plan(own))[1]).toEqual({ name: "Ben", call: "09:30", own: true });
    expect(setCastCall("day", "ben", undefined)(own).days![0]).toEqual(project().days![0]);
  });

  it("can have others, and leave out who is in a shot", () => {
    const more = addCast("day", "Finn")(project());
    expect(names(more)).toEqual(["Ana", "Ben", "Finn"]);
    const less = removeCast("day", "Ana")(more);
    expect(names(less)).toEqual(["Ben", "Finn"]);
    expect(names(addCast("day", "ANA")(less))).toEqual(["Ana", "Ben", "Finn"]);
    expect(names(removeCast("day", "Finn")(less))).toEqual(["Ben"]);
  });

  it("keeps a call time for when their shot comes back", () => {
    const own = setCastCall("day", "Ben", "09:30")(project());
    const away = { ...own, days: [{ ...own.days![0]!, items: [{ shotId: "a" }] }] };
    expect(names(away)).toEqual(["Ana"]);
    expect(away.days[0]!.cast).toEqual([{ name: "Ben", call: "09:30" }]);
  });
});

describe("putting someone in a row's shots", () => {
  const cast = (p: Project) => p.scenes[0]!.shots.map((one) => one.cast?.join("+") ?? "");

  it("does so for every shot of a setup that isn't cut, once each", () => {
    const setup = plan(project()).rows[2]!;
    expect(cast(setCastIn("day", "Ben", setup, true)(project()))).toEqual(["Ana", "Ben", "ana +Ben", "Cleo"]);
    expect(cast(setCastIn("day", "Ana", setup, false)(project()))).toEqual(["Ana", "Ben", "", "Cleo"]);
    expect(cast(setCastIn("day", "Ana", plan(project()).rows[3]!, true)(project()))[3]).toBe("Cleo");
  });

  it("does so for a whole scene from the scene's row", () => {
    const items = [{ shotId: "a", withScene: true as const }, { shotId: "b", withScene: true as const }, { shotId: "c", withScene: true as const }];
    const scene = plan(project({ items })).parts[0]!;
    expect(scene.rows).toHaveLength(2);
    expect(cast(setCastIn("day", "Finn", scene, true)(project({ items })))).toEqual(["Ana+Finn", "Ben+Finn", "ana +Finn", "Cleo"]);
  });

  it("keeps them on the day after their last shot, to put them in another", () => {
    const out = setCastIn("day", "Ben", plan(project()).rows[2]!, false)(project());
    expect(names(out)).toEqual(["Ana", "Ben"]);
    expect(cast(out)).toEqual(["Ana", "", "ana ", "Cleo"]);
    expect(names(removeCast("day", "Ben")(out))).toEqual(["Ana"]);
  });
});

describe("what the cast does during the day", () => {
  it("is in a shot or waits, from the call to the last shot", () => {
    expect(times(project())).toEqual([["in", "waits"], ["waits", "waits"], ["in", "in"], [undefined, undefined]]);
  });

  it("starts with a later call time, but never after the first shot", () => {
    expect(times(setCastCall("day", "Ben", "09:15")(project())).map((row) => row[1])).toEqual([undefined, "waits", "in", undefined]);
    expect(times(setCastCall("day", "Ben", "23:00")(project())).map((row) => row[1])).toEqual([undefined, undefined, "in", undefined]);
  });

  it("is told shot by shot in an open setup", () => {
    const p = project();
    const does = castTimes(plan(p), dayCast(plan(p)), true);
    expect(shotRows(plan(p).rows[2]!).map(does)).toEqual([["waits", "in"], ["in", undefined]]);
  });

  it("is nothing for someone with no shots", () => {
    expect(times(addCast("day", "Finn")(project())).map((row) => row[2])).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("starts with the day when shots have no times", () => {
    expect(times(setCastCall("day", "Ben", "23:00")(project()), false).map((row) => row[1])).toEqual(["waits", "waits", "in", undefined]);
  });
});
