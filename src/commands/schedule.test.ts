import { beforeEach, describe, expect, it, vi } from "vitest";
import { createScene, createShot } from "../model/defaults";
import { addScene, addShot } from "../model/edits";
import { addToDay, dayPlans, itemId } from "../model/schedule";
import { addSetup, createSetup, linkShots } from "../model/setups";
import { usePrefsStore } from "../stores/prefsStore";
import { freshProject, replaceProject, undoProject, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import * as commands from ".";

const session = () => useSessionStore.getState();
const project = () => useProjectStore.getState().project;
const openSchedule = () => {
  commands.showTab("shotlist");
  session().setTableOf("schedule");
};
const days = () => (project().days ?? []).map((day) => day.items.map(itemId).join(" "));
const shots = () => project().scenes.flatMap((scene) => scene.shots).length;

/** Scene k with a and b in setup x and c alone, all on one day. The schedule is in front. */
beforeEach(() => {
  const scene = { ...createScene(), id: "k" };
  const start = freshProject();
  const edits = [addScene(scene), ...["a", "b", "c"].map((id) => addShot("k", { ...createShot(start), id })), addSetup("k", { ...createSetup("1-1"), id: "x" }), linkShots(["a", "b"], "x")];
  replaceProject(edits.reduce((p, edit) => edit(p), start));
  session().clearSelection();
  openSchedule();
  commands.setDay(["a", "b", "c"], "new");
});

describe("deleting on the schedule", () => {
  it("takes a setup off its day and keeps it, as one step", () => {
    session().select("setup", "x");
    commands.deleteSelection();
    expect([days(), shots(), project().scenes[0]!.setups!.length]).toEqual([["c"], 3, 1]);
    undoProject();
    expect(days()).toEqual(["a b c"]);
  });

  it("takes off only the row that was clicked, or all of a scene", () => {
    commands.setDay(["b"], "new");
    session().selectDayRow("b", "setup", "x");
    commands.deleteSelection();
    expect(days()).toEqual(["a c", ""]);
    session().select("scene", "k");
    commands.deleteSelection();
    expect([days(), shots()]).toEqual([["", ""], 3]);
  });

  it("deletes a shot everywhere else", () => {
    session().setTab("script");
    session().select("shot", "c");
    commands.deleteSelection();
    expect([days(), shots()]).toEqual([["a b"], 2]);
  });
});

describe("time blocks", () => {
  it("go before a row or at the end, are copied, and are gone once removed", () => {
    const day = project().days![0]!.id;
    const lunch = commands.newBlock(day, "c");
    expect(days()).toEqual([`a b ${lunch} c`]);
    expect(session().selection).toEqual({ kind: "block", ids: [lunch] });
    commands.duplicateSelection();
    const [copy] = session().selection!.ids;
    expect(days()).toEqual([`a b ${lunch} ${copy} c`]);
    commands.deleteSelection();
    expect([days(), session().selection]).toEqual([[`a b ${lunch} c`], null]);
    expect(commands.newBlock(day)).toBe(itemId(project().days![0]!.items.at(-1)!));
  });

  it("are let go on another tab, where a setup's plan is what shows", () => {
    commands.newBlock(project().days![0]!.id);
    session().setTab("script");
    expect(session().selection).toBeNull();
  });
});

describe("days", () => {
  it("are added selected, and removed without their shots", async () => {
    commands.newDay();
    expect(session().selection).toEqual({ kind: "day", ids: [project().days![1]!.id] });
    commands.deleteSelection();
    await vi.waitFor(() => expect(days()).toEqual(["a b c"]));
    usePrefsStore.setState({ confirmDeletes: false });
    await commands.removeDay(project().days![0]!.id);
    usePrefsStore.setState({ confirmDeletes: true });
    expect([days(), shots(), dayPlans(project())]).toEqual([[], 3, []]);
  });
});

describe("something scheduled again", () => {
  it("is on both days until one is removed, and the other isn't picked next", () => {
    commands.newDay();
    commands.applySchedule(addToDay(["a", "b"], project().days![1]!.id));
    const again = project().days![1]!.items.map(itemId);
    expect(days()).toEqual(["a b c", again.join(" ")]);
    session().selectDayRow(again[0]!, "setup", "x");
    commands.deleteSelection();
    expect([days(), session().selection]).toEqual([["a b c", ""], null]);
    commands.deleteSelection();
    expect(days()).toEqual(["a b c", ""]);
  });

  it("leaves every day when it was picked in the list", () => {
    commands.newDay();
    commands.applySchedule(addToDay(["c"], project().days![1]!.id));
    session().select("shot", "c");
    commands.deleteSelection();
    expect(days()).toEqual(["a b", ""]);
  });
});

describe("the key for the Shot list", () => {
  it("opens the table used last, and goes back to the tab before it with the same shot", () => {
    commands.showTab("storyboards");
    session().select("shot", "b");
    commands.toggleShotList();
    expect([session().tab, session().tableOf]).toEqual(["shotlist", "schedule"]);
    commands.toggleShotList();
    expect(session().tab).toBe("storyboards");
    expect(session().selection).toEqual({ kind: "shot", ids: ["b"] });
  });

  it("lets go of a day when the table changes, and keeps a setup", () => {
    session().select("day", project().days![0]!.id);
    session().setTableOf("shots");
    expect(session().selection).toBeNull();
    session().select("setup", "x");
    session().setTableOf("schedule");
    expect(session().selection).toEqual({ kind: "setup", ids: ["x"] });
  });
});
