import { beforeEach, describe, expect, it, vi } from "vitest";
import * as commands from "./index";
import { createProject, createScene } from "../model/defaults";
import { findShot } from "../model/edits";
import type { Shot } from "../model/types";
import { onSetNow, takesNow } from "../stores/onSet";
import { replaceProject, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

const shot = (id: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...more });
const session = () => useSessionStore.getState();
const project = () => useProjectStore.getState().project;
const openSchedule = () => {
  commands.showTab("table");
  session().setTableOf("schedule");
};
const now = () => onSetNow(project(), session());
const up = () => now().found?.shot.id;
const status = (id: string) => findShot(project(), id)!.shot.status;

/** Day 1 has setup 1-1 with a and b, then c. Shot d is on no day. */
beforeEach(() => {
  const p = createProject();
  p.scenes = [{ ...createScene(), id: "k", setups: [{ id: "x", name: "1-1", defaults: {} }], shots: [shot("a", { setupId: "x" }), shot("b", { setupId: "x" }), shot("c"), shot("d")] }];
  p.days = [{ id: "one", items: [{ shotId: "a" }, { shotId: "b" }, { shotId: "c" }] }];
  replaceProject(p);
  session().reset();
  commands.showTab("onset");
});

describe("the shot that is up", () => {
  it("is the first left, or the one picked in the day's list", () => {
    expect([up(), now().dayId]).toEqual(["a", "one"]);
    commands.setShotStatus("a", "shot");
    expect(up()).toBe("b");
    commands.pickSetShot("c");
    expect(up()).toBe("c");
    commands.pickSetDay(undefined);
    expect([up(), now().dayId]).toEqual(["d", undefined]);
  });

  it("is the same again after another tab, where it was picked or not", () => {
    commands.pickSetShot("c");
    openSchedule();
    expect(session().selection).toEqual({ kind: "shot", ids: ["c"] });
    session().select("shot", "b");
    commands.showTab("onset");
    expect(up()).toBe("c");
    // The day too, and its sound.
    commands.pickSetDay(undefined);
    commands.showTab("script");
    session().select("setup", "x");
    commands.showTab("onset");
    expect([up(), now().dayId]).toEqual(["d", undefined]);
    commands.showSound();
    commands.showTab("script");
    session().select("shot", "a");
    commands.showTab("onset");
    expect(now().sound).toBe(true);
    commands.openOnSet("b", "one");
    expect([up(), now().dayId, now().sound]).toEqual(["b", "one", false]);
  });

  it("goes on to the next one left when filmed, as one step", () => {
    commands.pickSetShot("a");
    commands.filmedAndNext();
    expect([status("a"), up()]).toEqual(["shot", "b"]);
    commands.undo();
    expect(status("a")).toBe("planned");
  });

  it("stays when Delete, Cut, Paste or Duplicate are pressed", () => {
    commands.pickSetShot("a");
    const before = project();
    commands.copy();
    for (const press of [commands.deleteSelection, commands.cut, commands.paste, commands.duplicateSelection, commands.selectAllOnPage, commands.deselect]) press();
    expect([project() === before, up()]).toEqual([true, "a"]);
  });

  it("can be one nobody planned, which one undo takes away", () => {
    commands.pickSetShot("b");
    const before = project();
    commands.addShotOnSet();
    const id = up()!;
    expect(project().days![0]!.items.map((item) => ("shotId" in item ? item.shotId : ""))).toEqual(["a", "b", id, "c"]);
    expect(findShot(project(), id)!.shot.setupId).toBe("x");
    commands.undo();
    expect(project().scenes).toEqual(before.scenes);
    expect([now().dayId, up()]).toEqual(["one", "b"]);
  });
});

describe("takes", () => {
  const numbers = () => takesNow(project(), now(), session().takeId).takes.map((take) => take.number);
  const inHand = () => takesNow(project(), now(), session().takeId).take;

  it("are added at once and don't start the time", () => {
    commands.pickSetShot("a");
    commands.newTake();
    commands.newTake();
    expect([numbers(), session().takeTimer, inHand()!.number]).toEqual([[1, 2], null, 2]);
    commands.undo();
    expect(numbers()).toEqual([1]);
  });

  it("can be looked back at without changing the shot, and the newest is in hand after a new one", () => {
    commands.pickSetShot("a");
    commands.newTake();
    const first = inHand()!.id;
    commands.newTake();
    session().setOnSet({ takeId: first });
    expect([inHand()!.number, up()]).toEqual([1, "a"]);
    commands.newTake();
    expect(inHand()!.number).toBe(3);
    commands.removeTake(inHand()!.id);
    expect(numbers()).toEqual([1, 2]);
  });

  it("keep the time that runs when it stops or the next take comes", () => {
    vi.useFakeTimers();
    try {
      commands.pickSetShot("a");
      commands.newTake();
      const { id } = inHand()!;
      commands.startTake(id);
      vi.advanceTimersByTime(77_000);
      commands.newTake();
      expect(project().takes!.map((take) => take.seconds)).toEqual([77, undefined]);
      commands.startTake(inHand()!.id);
      vi.advanceTimersByTime(5_000);
      commands.stopTake();
      expect([project().takes![1]!.seconds, session().takeTimer]).toEqual([5, null]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("are rated and timed by key: the one in hand, or the last", () => {
    const takes = () => takesNow(project(), now(), session().takeId).takes;
    commands.rateTake("best");
    commands.timeTake();
    expect([takes().length, session().takeTimer]).toEqual([0, null]);
    commands.newTake();
    commands.newTake();
    commands.rateTake("good");
    session().setOnSet({ takeId: takes()[0]!.id });
    commands.rateTake("bad");
    expect(takes().map((take) => take.rating)).toEqual(["bad", "good"]);
    commands.rateTake("bad");
    expect(takes()[0]!.rating).toBeUndefined();
    commands.timeTake();
    expect(session().takeTimer?.id).toBe(takes()[0]!.id);
    commands.timeTake();
    expect([session().takeTimer, takes()[0]!.seconds]).toEqual([null, 0]);
  });

  it("can be sound with no shot", () => {
    commands.pickSetShot("a");
    commands.showSound();
    commands.newTake();
    expect([now().sound, inHand()!.shotId, inHand()!.dayId]).toEqual([true, undefined, "one"]);
    commands.openOnSet("c");
    expect([now().sound, up()]).toEqual([false, "c"]);
  });
});
